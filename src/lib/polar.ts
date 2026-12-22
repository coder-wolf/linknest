import { createHmac, timingSafeEqual } from "node:crypto";
import type { PlanKey } from "@/lib/plans";

const DEFAULT_API_BASE = "https://api.polar.sh";
export const POLAR_API_VERSION = "2026-10";

export type PaidPlanKey = Extract<PlanKey, "PRO">;

type PolarConfig = {
  accessToken?: string;
  webhookSecret?: string;
  proProductId?: string;
  apiBase: string;
};

function config(): PolarConfig {
  return {
    accessToken: process.env.POLAR_ACCESS_TOKEN?.trim(),
    webhookSecret: process.env.POLAR_WEBHOOK_SECRET?.trim(),
    proProductId: process.env.POLAR_PRODUCT_PRO?.trim(),
    apiBase: (process.env.POLAR_API_BASE?.trim() || DEFAULT_API_BASE).replace(/\/$/, ""),
  };
}

export function appUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function isPaidPlan(value: unknown): value is PaidPlanKey {
  return value === "PRO";
}

export function productIdForPlan() {
  return config().proProductId;
}

export function planForProduct(productId: unknown): PaidPlanKey | null {
  if (productId === undefined || productId === null) return null;
  const env = config();
  const value = String(productId);
  if (env.proProductId && value === env.proProductId) return "PRO";
  return null;
}

/** The access token and Pro product must be configured to sell. */
export function isCheckoutConfigured() {
  const env = config();
  return Boolean(env.accessToken && env.proProductId);
}

export function isWebhookConfigured() {
  return Boolean(config().webhookSecret);
}

function apiHeaders(accessToken: string): HeadersInit {
  return {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Bearer ${accessToken}`,
    "Polar-Version": POLAR_API_VERSION,
  };
}

function dateOrNull(value: unknown) {
  if (typeof value !== "string" || !value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Cancels an active subscription at the end of the current billing period. */
export async function cancelSubscription(subscriptionId: string) {
  const env = config();
  if (!env.accessToken) {
    throw new Error("Polar is not configured.");
  }

  const response = await fetch(`${env.apiBase}/v1/subscriptions/${subscriptionId}`, {
    method: "PATCH",
    headers: apiHeaders(env.accessToken),
    body: JSON.stringify({ cancel_at_period_end: true }),
  });

  // A missing subscription is already effectively cancelled.
  if (response.status === 404) {
    return { endsAt: null as Date | null };
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error(
      `Polar cancel failed (${response.status}): ${detail.slice(0, 500)}`,
    );
    throw new Error("Polar cancellation request failed.");
  }

  const payload = (await response.json().catch(() => null)) as {
    ends_at?: unknown;
    current_period_end?: unknown;
  } | null;
  const endsAt =
    dateOrNull(payload?.ends_at) ?? dateOrNull(payload?.current_period_end);

  return { endsAt };
}

/** Revokes a subscription immediately. Used when deleting an account. */
export async function revokeSubscription(subscriptionId: string) {
  const env = config();
  if (!env.accessToken) {
    throw new Error("Polar is not configured.");
  }

  const response = await fetch(`${env.apiBase}/v1/subscriptions/${subscriptionId}`, {
    method: "DELETE",
    headers: apiHeaders(env.accessToken),
  });

  // Already revoked or missing subscriptions need no further action.
  if (response.status === 404 || response.status === 403) {
    return;
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error(
      `Polar revoke failed (${response.status}): ${detail.slice(0, 500)}`,
    );
    throw new Error("Polar revocation request failed.");
  }
}

export async function createCustomerPortalUrl(
  customerId: string,
  returnUrl: string,
) {
  const env = config();
  if (!env.accessToken) return null;

  try {
    const response = await fetch(`${env.apiBase}/v1/customer-sessions/`, {
      method: "POST",
      headers: apiHeaders(env.accessToken),
      body: JSON.stringify({
        customer_id: customerId,
        return_url: returnUrl,
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(
        `Polar customer portal failed (${response.status}): ${detail.slice(0, 500)}`,
      );
      return null;
    }

    const payload = (await response.json().catch(() => null)) as {
      customer_portal_url?: unknown;
    } | null;
    const url = payload?.customer_portal_url;
    return typeof url === "string" && url.startsWith("https://") ? url : null;
  } catch (error) {
    console.error("Polar customer portal request failed", error);
    return null;
  }
}

export async function createCheckout({
  plan,
  email,
  userId,
  redirectUrl,
}: {
  plan: PaidPlanKey;
  email: string;
  userId: string;
  redirectUrl: string;
}) {
  const env = config();
  const productId = productIdForPlan();

  if (!env.accessToken || !productId) {
    throw new Error(`Polar is not configured for the ${plan} plan.`);
  }

  const response = await fetch(`${env.apiBase}/v1/checkouts/`, {
    method: "POST",
    headers: apiHeaders(env.accessToken),
    body: JSON.stringify({
      products: [productId],
      customer_email: email,
      external_customer_id: userId,
      metadata: { user_id: userId, plan },
      success_url: redirectUrl,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error(
      `Polar checkout failed (${response.status}): ${detail.slice(0, 500)}`,
    );
    throw new Error("Polar checkout request failed.");
  }

  const payload = (await response.json()) as { url?: unknown };
  const url = payload.url;
  if (typeof url !== "string" || !url.startsWith("https://")) {
    throw new Error("Polar did not return a checkout URL.");
  }

  return url;
}

export type PolarSubscription = {
  id?: string;
  status?: string;
  product_id?: string;
  customer_id?: string;
  customer?: {
    external_id?: string | null;
    email?: string | null;
  } | null;
  metadata?: Record<string, unknown> | null;
  current_period_start?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
  canceled_at?: string | null;
  ended_at?: string | null;
  ends_at?: string | null;
  paused_at?: string | null;
  resumes_at?: string | null;
  modified_at?: string | null;
  created_at?: string | null;
};

export type PolarWebhook = {
  type?: string;
  timestamp?: string;
  api_version?: string;
  data?: PolarSubscription;
};

/** Polar signs webhooks using Standard Webhooks (HMAC-SHA256). */
export function verifyWebhookSignature(
  rawBody: string,
  headers: {
    id: string | null;
    timestamp: string | null;
    signature: string | null;
  },
) {
  const secret = config().webhookSecret;
  if (!secret || !headers.id || !headers.timestamp || !headers.signature) {
    return false;
  }

  const timestamp = Number(headers.timestamp);
  if (!Number.isFinite(timestamp)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300) return false;

  const signedPayload = `${headers.id}.${headers.timestamp}.${rawBody}`;
  const signatures = headers.signature
    .split(/\s+/)
    .flatMap((token) => {
      const comma = token.indexOf(",");
      if (comma === -1 || token.slice(0, comma) !== "v1") return [];
      const value = token.slice(comma + 1);
      return value ? [value] : [];
    });
  if (signatures.length === 0) return false;

  // Secrets created since September 2026 use Standard Webhooks; older Polar
  // secrets signed with the raw secret string. Try both so either works.
  const rawSecret = secret.startsWith("whsec_")
    ? secret.slice("whsec_".length)
    : secret;
  const keys = [Buffer.from(rawSecret, "base64"), Buffer.from(secret, "utf8")];

  for (const key of keys) {
    if (key.length === 0) continue;
    const expected = createHmac("sha256", key).update(signedPayload).digest("base64");
    for (const provided of signatures) {
      const expectedBuffer = Buffer.from(expected, "utf8");
      const providedBuffer = Buffer.from(provided, "utf8");
      if (
        expectedBuffer.length === providedBuffer.length &&
        timingSafeEqual(expectedBuffer, providedBuffer)
      ) {
        return true;
      }
    }
  }

  return false;
}

export type PolarSubscriptionStatus = "ACTIVE" | "PAST_DUE" | "PAUSED" | "CANCELED";

export function mapSubscriptionStatus(
  data: PolarSubscription,
): PolarSubscriptionStatus | null {
  switch (data.status) {
    case "active":
    case "trialing":
    case "trial_ended":
      return data.cancel_at_period_end ? "CANCELED" : "ACTIVE";
    case "past_due":
      return "PAST_DUE";
    case "paused":
      return "PAUSED";
    case "canceled":
    case "unpaid":
    case "incomplete":
    case "incomplete_expired":
      return "CANCELED";
    default:
      return null;
  }
}

/** Whether a Polar subscription status still entitles the user to paid features. */
export function statusGrantsAccess(status: unknown) {
  return (
    status === "active" ||
    status === "trialing" ||
    status === "trial_ended" ||
    status === "past_due"
  );
}

export function subscriptionPeriodEnd(data: PolarSubscription) {
  return dateOrNull(data.ends_at) ?? dateOrNull(data.current_period_end);
}

export function subscriptionUpdatedAt(
  data: PolarSubscription,
  eventTimestamp: unknown,
) {
  return dateOrNull(data.modified_at) ?? dateOrNull(eventTimestamp);
}

/** Resolves the local user id we attached at checkout. */
export function subscriptionUserId(data: PolarSubscription) {
  const fromMetadata = data.metadata?.user_id;
  if (typeof fromMetadata === "string" && fromMetadata) return fromMetadata;
  const externalId = data.customer?.external_id;
  if (typeof externalId === "string" && externalId) return externalId;
  return null;
}
