"use server";

import { Prisma } from "@prisma/client";
import { compare, hash } from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signOut } from "@/lib/auth";
import { sendVerificationEmail } from "@/lib/email";
import { issueEmailVerificationToken } from "@/lib/email-verification";
import { revokeSubscription } from "@/lib/polar";
import { prisma } from "@/lib/prisma";
import { rateLimit, rateLimitMessage } from "@/lib/rate-limit";
import {
  DEMO_READ_ONLY_MESSAGE,
  isDemoAccount,
  requireProfile,
  requireUser,
} from "@/lib/session";
import { UploadError, removeAvatar as deleteAvatarBlob, uploadAvatar } from "@/lib/uploads";
import {
  bioSchema,
  displayNameSchema,
  emailSchema,
  passwordSchema,
  usernameSchema,
} from "@/lib/validation";

export type SettingsState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string>;
};

function invalid(error: z.ZodError): SettingsState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
  }
  return { error: error.issues[0]?.message, fieldErrors };
}

const profileSchema = z.object({
  displayName: displayNameSchema,
  username: usernameSchema,
  bio: bioSchema.optional(),
});

export async function updateProfileAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const { user, profile } = await requireProfile();
  if (isDemoAccount(user)) return { error: DEMO_READ_ONLY_MESSAGE };
  const parsed = profileSchema.safeParse({
    displayName: formData.get("displayName"),
    username: formData.get("username"),
    bio: formData.get("bio") ?? "",
  });
  if (!parsed.success) return invalid(parsed.error);

  const avatarFile = formData.get("avatarFile");
  const shouldRemoveAvatar = formData.get("removeAvatar") === "on";

  let avatarUrl = profile.avatarUrl;
  let uploadedUrl: string | null = null;

  if (avatarFile instanceof File && avatarFile.size > 0) {
    try {
      uploadedUrl = await uploadAvatar({
        userId: user.id,
        file: avatarFile,
        previousUrl: profile.avatarUrl,
      });
      avatarUrl = uploadedUrl;
    } catch (error) {
      return {
        error:
          error instanceof UploadError
            ? error.message
            : "We couldn't upload that photo. Please try again.",
      };
    }
  } else if (shouldRemoveAvatar) {
    avatarUrl = null;
  }

  const oldUsername = profile.username;

  try {
    await prisma.profile.update({
      where: { id: profile.id },
      data: {
        displayName: parsed.data.displayName,
        username: parsed.data.username,
        bio: parsed.data.bio || null,
        avatarUrl,
      },
    });
  } catch (error) {
    if (uploadedUrl) await deleteAvatarBlob(uploadedUrl);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { fieldErrors: { username: "That username is taken. Try another one." } };
    }
    throw error;
  }

  if (shouldRemoveAvatar && !uploadedUrl) {
    await deleteAvatarBlob(profile.avatarUrl);
  }

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard");
  revalidatePath(`/${oldUsername}`);
  revalidatePath(`/${parsed.data.username}`);
  return { success: "Profile updated" };
}

export async function updateEmailAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await requireUser();
  if (isDemoAccount(user)) return { error: DEMO_READ_ONLY_MESSAGE };
  const limiter = await rateLimit(`settings-password:${user.id}`, 10, 15 * 60 * 1000);
  if (!limiter.ok) return { error: rateLimitMessage(limiter.retryAfter) };
  const email = emailSchema.safeParse(formData.get("email"));
  if (!email.success) return { fieldErrors: { email: "Enter a valid email address" } };

  const password = String(formData.get("password") ?? "");
  const validPassword = password ? await compare(password, user.passwordHash) : false;
  if (!validPassword) return { fieldErrors: { password: "Password is incorrect" } };

  if (email.data === user.email) return { success: "That's already your email" };

  const existing = await prisma.user.findUnique({
    where: { email: email.data },
    select: { id: true },
  });
  if (existing) return { fieldErrors: { email: "That email address can't be used. Try another one." } };

  await prisma.user.update({
    where: { id: user.id },
    data: { email: email.data, emailVerified: null },
  });

  const token = await issueEmailVerificationToken(user.id);
  const sent = await sendVerificationEmail({
    to: email.data,
    name: user.profile?.displayName ?? email.data.split("@")[0],
    token,
  });
  if (!sent.ok) {
    console.error("Could not send verification email after email change", sent.error);
  }

  revalidatePath("/dashboard/settings");
  redirect("/verify-email?emailChanged=1");
}

const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export async function updatePasswordAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await requireUser();
  if (isDemoAccount(user)) return { error: DEMO_READ_ONLY_MESSAGE };
  const limiter = await rateLimit(`settings-password:${user.id}`, 10, 15 * 60 * 1000);
  if (!limiter.ok) return { error: rateLimitMessage(limiter.retryAfter) };
  const parsed = passwordChangeSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) return invalid(parsed.error);

  const valid = await compare(parsed.data.currentPassword, user.passwordHash);
  if (!valid) return { fieldErrors: { currentPassword: "Current password is incorrect" } };

  const passwordHash = await hash(parsed.data.newPassword, 12);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash, sessionVersion: { increment: 1 } },
  });

  // The version bump revokes every JWT, including this one, so sign out
  // deliberately instead of leaving the user on a dead session.
  await signOut({ redirectTo: "/login" });
  return { success: "Password updated" };
}

export async function deleteAccountAction(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await requireUser();
  if (isDemoAccount(user)) return { error: DEMO_READ_ONLY_MESSAGE };
  const limiter = await rateLimit(`settings-delete:${user.id}`, 10, 15 * 60 * 1000);
  if (!limiter.ok) return { error: rateLimitMessage(limiter.retryAfter) };
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");

  if (confirmation !== "DELETE") {
    return { fieldErrors: { confirmation: 'Type DELETE to confirm' } };
  }

  const valid = password ? await compare(password, user.passwordHash) : false;
  if (!valid) return { fieldErrors: { password: "Password is incorrect" } };

  // Deleting the local row without cancelling the provider subscription would
  // leave the customer subscribed and still being charged.
  if (user.subscription?.polarSubscriptionId) {
    try {
      await revokeSubscription(user.subscription.polarSubscriptionId);
    } catch {
      return {
        error:
          "We couldn't cancel your subscription automatically. Cancel it from the customer portal on the Billing page, then try deleting your account again.",
      };
    }
  }

  const avatarUrl = user.profile?.avatarUrl ?? null;
  await prisma.user.delete({ where: { id: user.id } });
  await deleteAvatarBlob(avatarUrl);
  await signOut({ redirectTo: "/" });
  return {};
}
