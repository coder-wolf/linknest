"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  appUrl,
  cancelSubscription,
  createCheckout,
  isCheckoutConfigured,
} from "@/lib/polar";
import { prisma } from "@/lib/prisma";
import {
  DEMO_READ_ONLY_MESSAGE,
  isDemoAccount,
  requireProfile,
} from "@/lib/session";

export type BillingState = {
  error?: string;
};

export type CancelPlanState = {
  error?: string;
  success?: string;
};

const checkoutSchema = z.object({
  plan: z.enum(["PRO"]),
});

export async function checkoutAction(
  _prev: BillingState,
  formData: FormData,
): Promise<BillingState> {
  const { user } = await requireProfile();
  if (isDemoAccount(user)) return { error: DEMO_READ_ONLY_MESSAGE };
  const parsed = checkoutSchema.safeParse({ plan: formData.get("plan") });
  if (!parsed.success) return { error: "Choose a plan to continue." };

  const subscription = user.subscription;
  if (
    subscription?.plan === parsed.data.plan &&
    (subscription.status === "ACTIVE" || subscription.status === "PAST_DUE")
  ) {
    return { error: "You're already subscribed to this plan." };
  }

  if (!isCheckoutConfigured()) {
    return {
      error:
        "Payments aren't configured yet. Add your Polar access token and product IDs first.",
    };
  }

  let url: string;
  try {
    url = await createCheckout({
      plan: parsed.data.plan,
      email: user.email,
      userId: user.id,
      redirectUrl: `${appUrl()}/dashboard/billing?checkout=success`,
    });
  } catch (error) {
    console.error("Could not start Polar checkout", error);
    return { error: "We couldn't start checkout. Please try again in a moment." };
  }

  redirect(url);
}

export async function cancelPlanAction(): Promise<CancelPlanState> {
  const { user } = await requireProfile();
  const subscription = user.subscription;

  if (isDemoAccount(user)) {
    return {
      error:
        "The shared demo account keeps its Pro plan so everyone can explore the app. Sign up for your own account to test cancelling.",
    };
  }

  if (!subscription || subscription.plan === "FREE") {
    return { error: "You're already on the Free plan." };
  }
  if (subscription.status === "CANCELED") {
    return { error: "Your plan is already scheduled to cancel." };
  }

  if (subscription.polarSubscriptionId) {
    try {
      const { endsAt } = await cancelSubscription(subscription.polarSubscriptionId);
      await prisma.subscription.update({
        where: { userId: user.id },
        data: {
          status: "CANCELED",
          ...(endsAt ? { currentPeriodEnd: endsAt } : {}),
        },
      });
    } catch (error) {
      console.error("Could not cancel subscription", error);
      return {
        error:
          "We couldn't cancel your plan automatically. Please use the customer portal or contact support.",
      };
    }

    revalidatePath("/dashboard/billing");
    revalidatePath("/dashboard");
    return { success: "Your plan has been canceled." };
  }

  // Comped and manually-granted plans have no provider subscription, so they
  // downgrade immediately.
  await prisma.subscription.update({
    where: { userId: user.id },
    data: {
      plan: "FREE",
      status: "ACTIVE",
      currentPeriodEnd: null,
    },
  });

  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard");
  return { success: "Your plan has been canceled. You're back on Free." };
}
