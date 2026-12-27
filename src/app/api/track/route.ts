import { NextRequest, NextResponse } from "next/server";
import { trackView } from "@/lib/analytics";
import { prisma } from "@/lib/prisma";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const MAX_BODY_BYTES = 4096;

export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body too large" }, { status: 413 });
  }

  let body: { profileId?: unknown } | null = null;
  try {
    body = JSON.parse(raw) as { profileId?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const profileId =
    typeof body?.profileId === "string" &&
    body.profileId.length > 0 &&
    body.profileId.length <= 64
      ? body.profileId
      : null;
  if (!profileId) {
    return NextResponse.json({ error: "profileId is required" }, { status: 400 });
  }

  const ip = clientIp(request.headers);
  const limiter = await rateLimit(`track:${ip}`, 120, 60_000);
  if (!limiter.ok) {
    return new NextResponse(null, {
      status: 429,
      headers: { "Retry-After": String(limiter.retryAfter) },
    });
  }

  const profile = await prisma.profile.findUnique({
    where: { id: profileId },
    select: { id: true, isPublished: true },
  });
  if (!profile || !profile.isPublished) {
    return new NextResponse(null, { status: 204 });
  }

  const profileLimiter = await rateLimit(`track-profile:${profile.id}`, 3000, 60_000);
  if (!profileLimiter.ok) {
    return new NextResponse(null, { status: 429 });
  }

  await trackView({
    profileId: profile.id,
    referrer: request.headers.get("referer"),
    userAgent: request.headers.get("user-agent"),
    ip,
    appHost: request.nextUrl.host,
  });

  return new NextResponse(null, { status: 204 });
}
