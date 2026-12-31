import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { resolveDataPlaneContext, rejectCredentialScope } from "@/lib/auth/project/data-plane";
import { createPasswordResetToken, PASSWORD_RESET_TTL_MS } from "@/lib/auth/password-reset";
import { recordAudit } from "@/lib/audit";
import { checkRateLimitOrError } from "@/lib/security/rate-limit";
import { isNonProductionEnvironment } from "@/lib/security/env-guard";
import { sendEmailViaResend } from "@/lib/notifications/resend";
import { err, ok } from "@/lib/api/response";
import { logger } from "@/lib/observability/logger";
import { z } from "zod";

const schema = z.object({
  email: z.string().email().max(255).transform((s) => s.toLowerCase().trim()),
});

export async function POST(req: NextRequest) {
  const { ctx } = await resolveDataPlaneContext();
  if (!ctx) return err("UNAUTHORIZED", "کلید API نامعتبر است.", 401);
  const scopeDenied = rejectCredentialScope(ctx.credential, "auth");
  if (scopeDenied) return scopeDenied;

  // Prevent reset-email bombing and account probing.
  const rl = await checkRateLimitOrError(ctx.credential.id, "auth.password_forgot", 5, 60_000);
  if (rl) return rl;

  let parsed: z.infer<typeof schema>;
  try {
    parsed = schema.parse(await req.json());
  } catch (e) {
    const message = e instanceof z.ZodError ? e.issues[0]?.message : null;
    return err("VALIDATION_ERROR", message ?? "ایمیل نامعتبر", 422);
  }

  const user = await db.projectUser.findUnique({
    where: {
      projectId_environmentId_email: {
        projectId: ctx.project.id,
        environmentId: ctx.environment.id,
        email: parsed.email,
      },
    },
  });

  // Always answer the same way, whether or not the account exists.
  let devToken: string | undefined;
  if (user && user.status === "active") {
    // One active token per user: a new request invalidates the old one.
    await db.projectPasswordReset.updateMany({
      where: { projectUserId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const reset = createPasswordResetToken();
    await db.projectPasswordReset.create({
      data: {
        projectUserId: user.id,
        tokenHash: reset.tokenHash,
        expiresAt: reset.expiresAt,
      },
    });

    if (isNonProductionEnvironment(ctx.environment.type)) {
      // Development and staging only: return the token so the flow is testable
      // before a delivery provider is wired up.
      devToken = reset.token;
    } else {
      await deliverResetToken({
        projectId: ctx.project.id,
        environmentId: ctx.environment.id,
        recipientUserId: user.id,
        email: user.email,
        phone: user.phone,
        token: reset.token,
      });
    }

    await recordAudit({
      actorType: "api_credential",
      actorId: ctx.credential.id,
      action: "project_user.password_reset_requested",
      resourceType: "project_user",
      resourceId: user.id,
      organizationId: ctx.project.organizationId,
      projectId: ctx.project.id,
      environmentId: ctx.environment.id,
      request: req,
      metadata: { email: parsed.email },
    });
  }

  return ok({
    ok: true,
    message: "در صورت وجود حساب، لینک بازنشانی ارسال شده است.",
    ...(devToken
      ? { resetToken: devToken, expiresInSeconds: PASSWORD_RESET_TTL_MS / 1000, devOnly: true }
      : {}),
  });
}

async function deliverResetToken(input: {
  projectId: string;
  environmentId: string;
  recipientUserId: string;
  email: string | null;
  phone: string | null;
  token: string;
}): Promise<void> {
  if (!input.email) {
    logger.warn("password reset token created without an email address", {
      module: "auth",
      projectId: input.projectId,
      environmentId: input.environmentId,
      projectUserId: input.recipientUserId,
    });
    return;
  }

  const result = await sendEmailViaResend({
    to: input.email,
    subject: "بازنشانی رمز عبور",
    text: `کد بازنشانی رمز عبور شما:\n${input.token}\n\nاین کد تا ۳۰ دقیقه معتبر است و فقط یک بار قابل استفاده است.`,
  });

  await db.notificationLog.create({
    data: {
      projectId: input.projectId,
      environmentId: input.environmentId,
      channel: "email",
      provider: "resend",
      recipient: input.email,
      recipientUserId: input.recipientUserId,
      status: result.ok ? "sent" : "failed",
      attempts: 1,
      providerMessageId: result.providerMessageId ?? null,
      errorMessage: result.errorMessage ?? null,
      sentAt: result.ok ? new Date() : null,
    },
  });

  if (!result.ok) {
    logger.error("password reset email delivery failed", {
      module: "auth",
      projectId: input.projectId,
      environmentId: input.environmentId,
      projectUserId: input.recipientUserId,
      errorMessage: result.errorMessage ?? "provider error",
    });
  }
}
