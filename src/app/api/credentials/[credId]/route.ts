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
  name: z.string().min(2).max(80).optional(),
  scopes: z.array(z.string().min(1).max(40)).max(20).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ credId: string }> }
) {
  const user = await requireUser();
  const { credId } = await params;

  const credential = await db.apiCredential.findUnique({
    where: { id: credId },
    include: { environment: { select: { projectId: true, id: true } } },
  });
  if (!credential) return err("NOT_FOUND", "کلید یافت نشد.", 404);

  const ctx = await resolveProjectForUser(user, credential.environment.projectId);
  if (!ctx) return err("NOT_FOUND", "کلید یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "credentials");
  if (denied) return denied;

  let parsed;
  try {
    parsed = updateSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  const updated = await db.apiCredential.update({
    where: { id: credId },
    data: {
      ...(parsed.name ? { name: parsed.name } : {}),
      ...(parsed.scopes ? { scopes: JSON.stringify(parsed.scopes) } : {}),
    },
  });

  await recordAudit({
    actorId: user.id,
    action: "credential.update",
    resourceType: "credential",
    resourceId: credId,
    organizationId: ctx.organization.id,
    projectId: ctx.project.id,
    environmentId: credential.environment.id,
    request: req,
    metadata: { name: parsed.name, scopes: parsed.scopes },
  });

  return ok({
    credential: {
      id: updated.id,
      name: updated.name,
      scopes: updated.scopes,
      status: updated.status,
    },
  });
}
