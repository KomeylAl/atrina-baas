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
  name: z.string().min(2).max(120).optional(),
  subject: z.string().max(200).nullable().optional(),
  body: z.string().min(5).max(10000).optional(),
  status: z.enum(["active", "archived"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; templateId: string }> }
) {
  const user = await requireUser();
  const { projectId, templateId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const template = await db.notificationTemplate.findUnique({ where: { id: templateId } });
  if (!template || template.projectId !== projectId) {
    return err("NOT_FOUND", "قالب یافت نشد.", 404);
  }

  let parsed;
  try {
    parsed = updateSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  const updated = await db.notificationTemplate.update({
    where: { id: templateId },
    data: {
      ...(parsed.name ? { name: parsed.name } : {}),
      ...(parsed.subject !== undefined ? { subject: parsed.subject } : {}),
      ...(parsed.body ? { body: parsed.body } : {}),
      ...(parsed.status ? { status: parsed.status } : {}),
    },
  });

  await recordAudit({
    actorId: user.id,
    action: "notification_template.update",
    resourceType: "notification_template",
    resourceId: templateId,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: template.environmentId,
    request: req,
    metadata: { code: template.code, channel: template.channel, ...parsed },
  });

  return ok({ template: updated });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; templateId: string }> }
) {
  const user = await requireUser();
  const { projectId, templateId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const template = await db.notificationTemplate.findUnique({ where: { id: templateId } });
  if (!template || template.projectId !== projectId) return err("NOT_FOUND", "قالب یافت نشد.", 404);
  await db.notificationTemplate.delete({ where: { id: template.id } });

  await recordAudit({
    actorId: user.id,
    action: "notification_template.delete",
    resourceType: "notification_template",
    resourceId: template.id,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: template.environmentId,
    request: req,
    metadata: { code: template.code, channel: template.channel },
  });

  return ok({ ok: true });
}
