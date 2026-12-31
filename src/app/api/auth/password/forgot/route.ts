import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { createPasswordResetToken, PASSWORD_RESET_TTL_MS } from "@/lib/auth/password-reset";
import { recordAudit } from "@/lib/audit";
import { checkRateLimitOrError } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/client-ip";
import { isResendConfigured, sendEmailViaResend } from "@/lib/notifications/resend";
import { err, ok } from "@/lib/api/response";
import { logger } from "@/lib/observability/logger";
import { z } from "zod";

const schema = z.object({
  email: z.string().email().max(255).transform((s) => s.toLowerCase().trim()),
});

/**
 * POST /api/auth/password/forgot — dashboard password reset request.
 * Always returns the same generic response whether or not the account exists.
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const ipLimit = await checkRateLimitOrError(`platform-ip:${ip}`, "auth.password_forgot", 10, 60_000);
  if (ipLimit) return ipLimit;

  let parsed: z.infer<typeof schema>;
  try {
    parsed = schema.parse(await req.json());
  } catch (e) {
    const message = e instanceof z.ZodError ? e.issues[0]?.message : null;
    return err("VALIDATION_ERROR", message ?? "ایمیل نامعتبر است.", 422);
  }

  const emailLimit = await checkRateLimitOrError(`platform-email:${parsed.email}`, "auth.password_forgot", 5, 60_000);
  if (emailLimit) return emailLimit;

  const user = await db.platformUser.findUnique({ where: { email: parsed.email } });

  let devToken: string | undefined;
  if (user && user.status === "active") {
    await db.platformPasswordReset.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const reset = createPasswordResetToken();
    await db.platformPasswordReset.create({
      data: {
        userId: user.id,
        tokenHash: reset.tokenHash,
        expiresAt: reset.expiresAt,
      },
    });

    const origin = process.env.APP_URL?.trim().replace(/\/+$/, "") || new URL(req.url).origin;
    const resetUrl = `${origin}/reset-password?email=${encodeURIComponent(user.email)}&token=${encodeURIComponent(reset.token)}`;

    if (isResendConfigured()) {
      const result = await sendEmailViaResend({
        to: user.email,
        subject: "بازنشانی رمز عبور داشبورد آترینا",
        text: `برای بازنشانی رمز عبور خود روی لینک زیر کلیک کنید:\n${resetUrl}\n\nاین لینک تا ۳۰ دقیقه معتبر است و فقط یک بار قابل استفاده است.`,
        html: `<p>برای بازنشانی رمز عبور خود روی لینک زیر کلیک کنید:</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>این لینک تا ۳۰ دقیقه معتبر است و فقط یک بار قابل استفاده است.</p>`,
      });
      if (!result.ok) {
        logger.error("dashboard password reset email failed", {
          module: "auth",
          userId: user.id,
          errorMessage: result.errorMessage ?? "unknown",
        });
      }
    } else if (process.env.NODE_ENV === "production") {
      logger.error("dashboard password reset email not configured", {
        module: "auth",
        userId: user.id,
        errorMessage: "RESEND_API_KEY is not set",
      });
    }

    if (process.env.NODE_ENV !== "production") {
      devToken = reset.token;
    }

    await recordAudit({
      actorType: "platform_user",
      actorId: user.id,
      action: "platform_user.password_reset_requested",
      resourceType: "platform_user",
      resourceId: user.id,
      request: req,
      metadata: { email: parsed.email },
    });
  }

  return ok({
    ok: true,
    message: "در صورت وجود حساب، لینک بازنشانی به ایمیل ارسال شد.",
    ...(devToken
      ? { resetToken: devToken, expiresInSeconds: PASSWORD_RESET_TTL_MS / 1000, devOnly: true }
      : {}),
  });
}
