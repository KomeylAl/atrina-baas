import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveOrgForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { slugify, uniqueSlug } from "@/lib/utils/slug";
import { err, ok } from "@/lib/api/response";
import { z } from "zod";
import { firstZodIssue } from "@/lib/api/zod";

const updateSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  slug: z.string().min(2).max(60).optional(),
  status: z.enum(["active", "suspended"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const user = await requireUser();
  const { orgId } = await params;
  const ctx = await resolveOrgForUser(user, orgId);
  if (!ctx) return err("NOT_FOUND", "سازمان یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "admin");
  if (denied) return denied;

  let parsed;
  try {
    parsed = updateSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  let slug: string | undefined;
  if (parsed.slug !== undefined) {
    const base = slugify(parsed.slug);
    slug = await uniqueSlug(
      async (candidate) =>
        (await db.organization.findFirst({
          where: { slug: candidate, id: { not: orgId } },
          select: { id: true },
        })) !== null,
      base
    );
  }

  const updated = await db.organization.update({
    where: { id: orgId },
    data: {
      ...(parsed.name !== undefined ? { name: parsed.name } : {}),
      ...(slug ? { slug } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
    },
  });

  await recordAudit({
    actorId: user.id,
    action: parsed.status === "suspended" ? "organization.suspend" : "organization.update",
    resourceType: "organization",
    resourceId: orgId,
    organizationId: orgId,
    request: req,
    metadata: parsed,
  });

  return ok({
    organization: {
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      status: updated.status,
    },
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const user = await requireUser();
  const { orgId } = await params;
  const ctx = await resolveOrgForUser(user, orgId);
  if (!ctx) return err("NOT_FOUND", "سازمان یافت نشد.", 404);
  if (ctx.role !== "owner") {
    return err("FORBIDDEN", "فقط مالک سازمان می‌تواند سازمان را حذف کند.", 403);
  }

  const now = new Date();
  await db.$transaction([
    db.project.updateMany({
      where: { organizationId: orgId, deletedAt: null },
      data: { status: "archived", deletedAt: now },
    }),
    db.organization.update({
      where: { id: orgId },
      data: { status: "deleted", deletedAt: now },
    }),
  ]);

  await recordAudit({
    actorId: user.id,
    action: "organization.delete",
    resourceType: "organization",
    resourceId: orgId,
    organizationId: orgId,
    request: req,
    metadata: { name: ctx.org.name, slug: ctx.org.slug },
  });

  return ok({ ok: true });
}
