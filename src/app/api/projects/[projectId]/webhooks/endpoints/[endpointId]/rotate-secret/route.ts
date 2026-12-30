import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { generateSessionToken } from "@/lib/security/crypto";
import { err, ok } from "@/lib/api/response";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; endpointId: string }> }
) {
  const user = await requireUser();
  const { projectId, endpointId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "credentials");
  if (denied) return denied;

  const endpoint = await db.webhookEndpoint.findUnique({ where: { id: endpointId } });
  if (!endpoint || endpoint.projectId !== projectId) {
    return err("NOT_FOUND", "endpoint یافت نشد.", 404);
  }

  const signingSecret = generateSessionToken(32);
  await db.webhookEndpoint.update({
    where: { id: endpointId },
    data: { signingSecret },
  });

  await recordAudit({
    actorId: user.id,
    action: "webhook_endpoint.rotate_secret",
    resourceType: "webhook_endpoint",
    resourceId: endpointId,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: endpoint.environmentId,
    request: req,
    metadata: { url: endpoint.url },
  });

  return ok({
    signingSecret,
    warning: "این signing secret فقط یک بار نمایش داده می‌شود.",
  });
}
