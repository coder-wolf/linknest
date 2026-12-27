import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

type RateLimitResult = { ok: boolean; retryAfter: number };
type Bucket = { count: number; resetAt: number };
type HeaderReader = { get(name: string): string | null };

const buckets = new Map<string, Bucket>();
let lastMemoryPrune = 0;

let tableReady: Promise<boolean> | null = null;
let lastDbPrune = 0;

export function clientIp(headerStore: HeaderReader) {
  // Prefer headers controlled by the hosting proxy; fall back to the last
  // x-forwarded-for hop so self-hosted clients can't spoof the first entry.
  const realIp = headerStore.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const vercelForwarded = headerStore.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelForwarded) return vercelForwarded;

  const forwarded = headerStore
    .get("x-forwarded-for")
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .at(-1);
  return forwarded || "local";
}

export async function clientKey(prefix: string) {
  const headerStore = await headers();
  return `${prefix}:${clientIp(headerStore)}`;
}

function hashKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

function pruneMemory(now: number) {
  if (now - lastMemoryPrune < 60_000 && buckets.size < 10_000) return;
  lastMemoryPrune = now;
  for (const [bucketKey, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(bucketKey);
  }
  while (buckets.size > 10_000) {
    const oldest = buckets.keys().next().value;
    if (!oldest) break;
    buckets.delete(oldest);
  }
}

function memoryRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  pruneMemory(now);

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }

  bucket.count += 1;
  if (bucket.count > limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }

  return { ok: true, retryAfter: 0 };
}

/**
 * Creates the backing table on first use so the durable limiter works even
 * before a schema push. Falls back to the in-memory limiter if unavailable.
 */
function ensureRateLimitTable() {
  if (!tableReady) {
    tableReady = prisma
      .$transaction(async (tx) => {
        await tx.$queryRawUnsafe<Array<{ lock: string }>>(
          "SELECT pg_advisory_xact_lock(hashtext('linknest_rate_limit_init'))::text AS lock",
        );
        await tx.$executeRawUnsafe(
          'CREATE TABLE IF NOT EXISTS "RateLimitBucket" ("key" TEXT NOT NULL, "count" INTEGER NOT NULL DEFAULT 0, "resetAt" BIGINT NOT NULL, CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key"))',
        );
        await tx.$executeRawUnsafe(
          'CREATE INDEX IF NOT EXISTS "RateLimitBucket_resetAt_idx" ON "RateLimitBucket"("resetAt")',
        );
        return true;
      })
      .catch((error) => {
        console.error("Rate limit storage unavailable; using in-memory fallback", error);
        return false;
      });
  }
  return tableReady;
}

/**
 * Shared limiter: persists counters in PostgreSQL so limits hold across
 * serverless instances, with an in-memory fallback if the database is down.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const hashedKey = hashKey(key);
  const dbReady = await ensureRateLimitTable();

  if (dbReady) {
    try {
      const now = BigInt(Date.now());
      const resetAt = now + BigInt(windowMs);
      const rows = await prisma.$queryRaw<Array<{ count: number; resetAt: bigint }>>`
        INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
        VALUES (${hashedKey}, 1, ${resetAt})
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE
            WHEN "RateLimitBucket"."resetAt" <= ${now} THEN 1
            ELSE "RateLimitBucket"."count" + 1
          END,
          "resetAt" = CASE
            WHEN "RateLimitBucket"."resetAt" <= ${now} THEN ${resetAt}
            ELSE "RateLimitBucket"."resetAt"
          END
        RETURNING "count", "resetAt"
      `;

      const row = rows[0];
      if (row) {
        if (Date.now() - lastDbPrune > 60 * 60 * 1000 && Math.random() < 0.05) {
          lastDbPrune = Date.now();
          const cutoff = BigInt(Date.now() - 24 * 60 * 60 * 1000);
          void prisma
            .$executeRaw`DELETE FROM "RateLimitBucket" WHERE "resetAt" < ${cutoff}`
            .catch(() => undefined);
        }

        const count = Number(row.count);
        if (count > limit) {
          const retryAfter = Math.max(
            1,
            Math.ceil((Number(row.resetAt) - Date.now()) / 1000),
          );
          return { ok: false, retryAfter };
        }
        return { ok: true, retryAfter: 0 };
      }
    } catch (error) {
      console.error("Rate limit query failed; using in-memory fallback", error);
    }
  }

  return memoryRateLimit(hashedKey, limit, windowMs);
}

export function rateLimitMessage(retryAfter: number) {
  const minutes = Math.max(1, Math.ceil(retryAfter / 60));
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}
