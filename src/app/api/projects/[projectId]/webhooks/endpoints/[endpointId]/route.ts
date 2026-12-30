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
  url: z.string().url().optional(),
  events: z.array(z.string()).min(1).max(20).optional(),
  status: z.enum(["active", "inactive"]).optional(),
});

function isBlockedHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.startsWith("192.168.") ||
    hostname.startsWith("10.") ||
    hostname.startsWith("169.254.")
  );
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; endpointId: string }> }
) {
  const user = await requireUser();
  const { projectId, endpointId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const endpoint = await db.webhookEndpoint.findUnique({ where: { id: endpointId } });
  if (!endpoint || endpoint.projectId !== projectId) {
    return err("NOT_FOUND", "endpoint یافت نشد.", 404);
  }

  let parsed;
  try {
    parsed = updateSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  if (parsed.url) {
    const target = new URL(parsed.url);
    if (isBlockedHost(target.hostname)) {
      return err("SSRF_BLOCKED", "آدرس داخلی مجاز نیست.", 400);
    }
  }

  const updated = await db.webhookEndpoint.update({
    where: { id: endpointId },
    data: {
      ...(parsed.url ? { url: parsed.url } : {}),
      ...(parsed.events ? { events: JSON.stringify(parsed.events) } : {}),
      ...(parsed.status ? { status: parsed.status } : {}),
    },
  });

  await recordAudit({
    actorId: user.id,
    action: "webhook_endpoint.update",
    resourceType: "webhook_endpoint",
    resourceId: endpointId,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: endpoint.environmentId,
    request: req,
    metadata: parsed,
  });

  return ok({
    endpoint: {
      id: updated.id,
      url: updated.url,
      events: JSON.parse(updated.events),
      status: updated.status,
    },
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; endpointId: string }> }
) {
  const user = await requireUser();
  const { projectId, endpointId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;
  const endpoint = await db.webhookEndpoint.findUnique({ where: { id: endpointId } });
  if (!endpoint || endpoint.projectId !== projectId) {
    return err("NOT_FOUND", "endpoint یافت نشد.", 404);
  }
  await db.webhookEndpoint.delete({ where: { id: endpointId } });

  await recordAudit({
    actorId: user.id,
    action: "webhook_endpoint.delete",
    resourceType: "webhook_endpoint",
    resourceId: endpointId,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: endpoint.environmentId,
    request: req,
    metadata: { url: endpoint.url },
  });

  return ok({ ok: true });
}
