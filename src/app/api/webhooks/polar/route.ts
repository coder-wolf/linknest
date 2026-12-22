import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  isWebhookConfigured,
  mapSubscriptionStatus,
  planForProduct,
  statusGrantsAccess,
  subscriptionPeriodEnd,
  subscriptionUpdatedAt,
  subscriptionUserId,
  verifyWebhookSignature,
  type PolarWebhook,
} from "@/lib/polar";

export const runtime = "nodejs";

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.created",
  "subscription.active",
  "subscription.updated",
  "subscription.canceled",
  "subscription.uncanceled",
  "subscription.cycled",
  "subscription.past_due",
  "subscription.revoked",
  "subscription.paused",
  "subscription.resumed",
  "subscription.migrated",
]);

export async function POST(request: NextRequest) {
  if (!isWebhookConfigured()) {
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  }

  const rawBody = await request.text();
  if (
    !verifyWebhookSignature(rawBody, {
      id: request.headers.get("webhook-id"),
      timestamp: request.headers.get("webhook-timestamp"),
      signature: request.headers.get("webhook-signature"),
    })
  ) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
  }

  let payload: PolarWebhook;
  try {
    payload = JSON.parse(rawBody) as PolarWebhook;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const event = payload.type;
  const data = payload.data;

  if (!event || !SUBSCRIPTION_EVENTS.has(event) || !data) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const subscriptionId = typeof data.id === "string" ? data.id : null;
  if (!subscriptionId) {
    return NextResponse.json({ error: "Missing subscription id" }, { status: 400 });
  }

  // Resolve the local row by the Polar subscription id first, then by the user
  // id we attached at checkout. Never fall back to email, since anyone can
  // enter another person's email at checkout.
  const existing = await prisma.subscription.findFirst({
    where: { polarSubscriptionId: subscriptionId },
    select: {
      userId: true,
      plan: true,
      status: true,
      polarUpdatedAt: true,
    },
  });

  let userId = existing?.userId ?? null;

  if (!userId) {
    const candidateUserId = subscriptionUserId(data);
    if (candidateUserId) {
      const user = await prisma.user.findUnique({
        where: { id: candidateUserId },
        select: { id: true },
      });
      userId = user?.id ?? null;
    }
  }

  if (!userId) {
    console.warn(`Polar webhook ${event}: no matching user for ${subscriptionId}`);
    return NextResponse.json({ received: true, ignored: true });
  }

  // The product is the source of truth. Checkout metadata can be set by
  // anyone on a checkout link, so it must never select the plan.
  const resolvedPlan = planForProduct(data.product_id);
  const plan = statusGrantsAccess(data.status)
    ? (resolvedPlan ?? existing?.plan ?? "FREE")
    : "FREE";
  const status = mapSubscriptionStatus(data) ?? existing?.status ?? "ACTIVE";
  const eventUpdatedAt = subscriptionUpdatedAt(data, payload.timestamp);

  // Polar can retry or deliver out of order; don't let an older event
  // overwrite a newer subscription state.
  if (
    existing?.polarUpdatedAt &&
    eventUpdatedAt &&
    eventUpdatedAt < existing.polarUpdatedAt
  ) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const customerId =
    typeof data.customer_id === "string" ? data.customer_id : null;
  const productId =
    typeof data.product_id === "string" ? data.product_id : null;

  await prisma.subscription.upsert({
    where: { userId },
    create: {
      userId,
      plan,
      status,
      currentPeriodEnd: subscriptionPeriodEnd(data),
      polarCustomerId: customerId,
      polarSubscriptionId: subscriptionId,
      polarProductId: productId,
      polarUpdatedAt: eventUpdatedAt,
    },
    update: {
      plan,
      status,
      currentPeriodEnd: subscriptionPeriodEnd(data),
      ...(customerId ? { polarCustomerId: customerId } : {}),
      polarSubscriptionId: subscriptionId,
      ...(productId ? { polarProductId: productId } : {}),
      ...(eventUpdatedAt ? { polarUpdatedAt: eventUpdatedAt } : {}),
    },
  });

  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard");

  return NextResponse.json({ received: true });
}
