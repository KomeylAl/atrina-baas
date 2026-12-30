import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { slugify, uniqueSlug } from "@/lib/utils/slug";
import { err, ok } from "@/lib/api/response";
import { z } from "zod";
import { firstZodIssue } from "@/lib/api/zod";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const user = await requireUser();
  const { projectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);

  const project = await db.project.findUnique({
    where: { id: projectId },
    include: {
      environments: {
        include: {
          _count: { select: { credentials: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      _count: { select: { auditLogs: true } },
    },
  });

  return ok({ project });
}

const updateSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  slug: z.string().min(2).max(60).optional(),
  description: z.string().max(280).nullable().optional(),
  status: z.enum(["active", "suspended", "archived"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const user = await requireUser();
  const { projectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  let parsed;
  try {
    parsed = updateSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  let slug: string | undefined;
  if (parsed.slug !== undefined && parsed.slug !== ctx.project.slug) {
    const base = slugify(parsed.slug);
    slug = await uniqueSlug(
      async (candidate) =>
        (await db.project.findFirst({
          where: {
            organizationId: ctx.project.organizationId,
            slug: candidate,
            id: { not: projectId },
          },
          select: { id: true },
        })) !== null,
      base
    );
  }

  const updated = await db.project.update({
    where: { id: projectId },
    data: {
      ...(parsed.name ? { name: parsed.name } : {}),
      ...(slug ? { slug } : {}),
      ...(parsed.description !== undefined ? { description: parsed.description } : {}),
      ...(parsed.status ? { status: parsed.status } : {}),
    },
  });

  await recordAudit({
    actorId: user.id,
    action: "project.update",
    resourceType: "project",
    resourceId: updated.id,
    organizationId: ctx.organization.id,
    projectId: updated.id,
    request: req,
    metadata: { changes: parsed, slug },
  });

  return ok({ project: updated });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const user = await requireUser();
  const { projectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "admin");
  if (denied) return denied;

  const now = new Date();
  const updated = await db.project.update({
    where: { id: projectId },
    data: { status: "archived", deletedAt: now },
  });

  await recordAudit({
    actorId: user.id,
    action: "project.delete",
    resourceType: "project",
    resourceId: updated.id,
    organizationId: ctx.organization.id,
    projectId: updated.id,
    request: req,
    metadata: { name: updated.name, slug: updated.slug },
  });

  return ok({ ok: true });
}
