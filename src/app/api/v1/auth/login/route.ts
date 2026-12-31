import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/security/crypto";
import { resolveDataPlaneContext, createProjectSession, rejectCredentialScope } from "@/lib/auth/project/data-plane";
import { checkRateLimitOrError } from "@/lib/security/rate-limit";
import { err, ok } from "@/lib/api/response";
import { recordAudit } from "@/lib/audit";
import { z } from "zod";
import { firstZodIssue } from "@/lib/api/zod";

const schema = z.object({
  email: z.string().email().max(255).transform((s) => s.toLowerCase().trim()),
  password: z.string().min(1).max(128),
});

export async function POST(req: NextRequest) {
  const { ctx } = await resolveDataPlaneContext();
  if (!ctx) return err("UNAUTHORIZED", "کلید API نامعتبر است.", 401);
  const scopeDenied = rejectCredentialScope(ctx.credential, "auth");
  if (scopeDenied) return scopeDenied;

  // Rate limit: 10 logins/min per apiKey
  const rl = await checkRateLimitOrError(ctx.credential.id, "auth.login", 10, 60_000);
  if (rl) return rl;

  if (ctx.credential.kind !== "publishable") {
    return err("FORBIDDEN", "این عملیات فقط با کلید publishable مجاز است.", 403);
  }

  let parsed;
  try {
    parsed = schema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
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

  if (!user || user.status !== "active" || !user.passwordHash) {
    return err("INVALID_CREDENTIALS", "ایمیل یا رمز عبور اشتباه است.", 401);
  }

  if (!verifyPassword(parsed.password, user.passwordHash)) {
    await recordAudit({
      actorType: "api_credential",
      actorId: ctx.credential.id,
      action: "project_user.login_failed",
      resourceType: "project_user",
      resourceId: user.id,
      projectId: ctx.project.id,
      environmentId: ctx.environment.id,
      request: req,
      metadata: { email: parsed.email },
    });
    return err("INVALID_CREDENTIALS", "ایمیل یا رمز عبور اشتباه است.", 401);
  }

  const token = await createProjectSession(user.id);

  await recordAudit({
    actorType: "api_credential",
    actorId: ctx.credential.id,
    action: "project_user.login",
    resourceType: "project_user",
    resourceId: user.id,
    projectId: ctx.project.id,
    environmentId: ctx.environment.id,
    request: req,
    metadata: { email: parsed.email },
  });

  return ok({
    user: { id: user.id, email: user.email, displayName: user.displayName, status: user.status },
    token,
  });
}
