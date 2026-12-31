import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword, hashSecret } from "@/lib/security/crypto";
import { isPasswordResetUsable } from "@/lib/auth/password-reset";
import { recordAudit } from "@/lib/audit";
import { checkRateLimitOrError } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/client-ip";
import { err, ok } from "@/lib/api/response";
import { z } from "zod";

const schema = z.object({
  email: z.string().email().max(255).transform((s) => s.toLowerCase().trim()),
  resetToken: z.string().min(20).max(256),
  newPassword: z.string().min(8).max(128),
});

/** POST /api/auth/password/reset — consume a dashboard reset token. */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkRateLimitOrError(`platform-ip:${ip}`, "auth.password_reset", 10, 60_000);
  if (rl) return rl;

  let parsed: z.infer<typeof schema>;
  try {
    parsed = schema.parse(await req.json());
  } catch (e) {
    const message = e instanceof z.ZodError ? e.issues[0]?.message : null;
    return err("VALIDATION_ERROR", message ?? "ورودی نامعتبر است.", 422);
  }

  const user = await db.platformUser.findUnique({ where: { email: parsed.email } });
  if (!user || user.status !== "active") {
    return err("INVALID_TOKEN", "توکن بازنشانی نامعتبر یا منقضی شده است.", 400);
  }

  const reset = await db.platformPasswordReset.findUnique({
    where: { tokenHash: hashSecret(parsed.resetToken) },
  });
  if (!reset || reset.userId !== user.id || !isPasswordResetUsable(reset)) {
    return err("INVALID_TOKEN", "توکن بازنشانی نامعتبر یا منقضی شده است.", 400);
  }

  // Consume the token atomically before changing the password.
  const consumed = await db.platformPasswordReset.updateMany({
    where: { id: reset.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (consumed.count !== 1) {
    return err("INVALID_TOKEN", "توکن بازنشانی نامعتبر یا منقضی شده است.", 400);
  }

  await db.platformUser.update({
    where: { id: user.id },
    data: { passwordHash: hashPassword(parsed.newPassword) },
  });

  // End every existing dashboard session.
  await db.userSession.updateMany({
    where: { userId: user.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  // Any other outstanding reset token is now useless.
  await db.platformPasswordReset.updateMany({
    where: { userId: user.id, usedAt: null },
    data: { usedAt: new Date() },
  });

  await recordAudit({
    actorType: "platform_user",
    actorId: user.id,
    action: "platform_user.password_reset",
    resourceType: "platform_user",
    resourceId: user.id,
    request: req,
    metadata: { email: parsed.email },
  });

  return ok({ ok: true });
}
