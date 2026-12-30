import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { err, ok } from "@/lib/api/response";
import { z } from "zod";
import { firstZodIssue } from "@/lib/api/zod";

const updateSchema = z.object({
  name: z.string().min(2).max(60).optional(),
  type: z.enum(["development", "staging", "production", "custom"]).optional(),
  status: z.enum(["active", "suspended", "archived"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ envId: string; projectId: string }> }
) {
  const user = await requireUser();
  const { envId, projectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const env = await db.environment.findUnique({
    where: { id: envId },
  });
  if (!env || env.projectId !== projectId) {
    return err("NOT_FOUND", "محیط یافت نشد.", 404);
  }

  let parsed;
  try {
    parsed = updateSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  const updated = await db.environment.update({
    where: { id: envId },
    data: {
      ...(parsed.name ? { name: parsed.name } : {}),
      ...(parsed.type ? { type: parsed.type } : {}),
      ...(parsed.status ? { status: parsed.status } : {}),
    },
  });

  await recordAudit({
    actorId: user.id,
    action: "environment.update",
    resourceType: "environment",
    resourceId: envId,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: envId,
    request: req,
    metadata: parsed,
  });

  return ok({ environment: updated });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ envId: string; projectId: string }> }
) {
  const user = await requireUser();
  const { envId, projectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "admin");
  if (denied) return denied;

  const env = await db.environment.findUnique({ where: { id: envId } });
  if (!env || env.projectId !== projectId) {
    return err("NOT_FOUND", "محیط یافت نشد.", 404);
  }

  const count = await db.environment.count({ where: { projectId } });
  if (count <= 1) {
    return err("LAST_ENVIRONMENT", "حداقل یک محیط باید برای پروژه باقی بماند.", 409);
  }

  await db.environment.delete({ where: { id: envId } });

  await recordAudit({
    actorId: user.id,
    action: "environment.delete",
    resourceType: "environment",
    resourceId: envId,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: envId,
    request: req,
    metadata: { name: env.name, slug: env.slug, type: env.type },
  });

  return ok({ ok: true });
}
