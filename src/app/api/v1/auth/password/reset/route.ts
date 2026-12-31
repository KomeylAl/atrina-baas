import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword, hashSecret } from "@/lib/security/crypto";
import { resolveDataPlaneContext, rejectCredentialScope } from "@/lib/auth/project/data-plane";
import { isPasswordResetUsable } from "@/lib/auth/password-reset";
import { recordAudit } from "@/lib/audit";
import { checkRateLimitOrError } from "@/lib/security/rate-limit";
import { err, ok } from "@/lib/api/response";
import { z } from "zod";

const schema = z.object({
  email: z.string().email().max(255).transform((s) => s.toLowerCase().trim()),
  newPassword: z.string().min(8).max(128),
  resetToken: z.string().min(20).max(256),
});

export async function POST(req: NextRequest) {
  const { ctx } = await resolveDataPlaneContext();
  if (!ctx) return err("UNAUTHORIZED", "کلید API نامعتبر است.", 401);
  const scopeDenied = rejectCredentialScope(ctx.credential, "auth");
  if (scopeDenied) return scopeDenied;

  const rl = await checkRateLimitOrError(ctx.credential.id, "auth.password_reset", 10, 60_000);
  if (rl) return rl;

  let parsed: z.infer<typeof schema>;
  try {
    parsed = schema.parse(await req.json());
  } catch (e) {
    const message = e instanceof z.ZodError ? e.issues[0]?.message : null;
    return err("VALIDATION_ERROR", message ?? "ورودی نامعتبر", 422);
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
  if (!user) return err("INVALID_TOKEN", "توکن بازنشانی نامعتبر یا منقضی شده است.", 400);

  const reset = await db.projectPasswordReset.findUnique({
    where: { tokenHash: hashSecret(parsed.resetToken) },
  });

  // The token must belong to this exact user and still be usable.
  if (
    !reset ||
    reset.projectUserId !== user.id ||
    !isPasswordResetUsable(reset)
  ) {
    return err("INVALID_TOKEN", "توکن بازنشانی نامعتبر یا منقضی شده است.", 400);
  }

  // Consume the token atomically before touching the password.
  const consumed = await db.projectPasswordReset.updateMany({
    where: { id: reset.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (consumed.count !== 1) {
    return err("INVALID_TOKEN", "توکن بازنشانی نامعتبر یا منقضی شده است.", 400);
  }

  await db.projectUser.update({
    where: { id: user.id },
    data: { passwordHash: hashPassword(parsed.newPassword) },
  });

  // A password change ends every existing session.
  await db.projectSession.updateMany({
    where: { userId: user.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  // Any other outstanding reset token is now useless.
  await db.projectPasswordReset.updateMany({
    where: { projectUserId: user.id, usedAt: null },
    data: { usedAt: new Date() },
  });

  await recordAudit({
    actorType: "api_credential",
    actorId: ctx.credential.id,
    action: "project_user.password_reset",
    resourceType: "project_user",
    resourceId: user.id,
    organizationId: ctx.project.organizationId,
    projectId: ctx.project.id,
    environmentId: ctx.environment.id,
    request: req,
    metadata: { email: parsed.email },
  });

  return ok({ ok: true });
}
