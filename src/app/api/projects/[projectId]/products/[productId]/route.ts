import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { err, ok } from "@/lib/api/response";
import { z } from "zod";
import { firstZodIssue } from "@/lib/api/zod";

async function resolveProduct(projectId: string, productId: string) {
  const product = await db.product.findUnique({ where: { id: productId } });
  if (!product || product.projectId !== projectId) return null;
  return product;
}

const updateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(280).nullable().optional(),
  status: z.enum(["active", "archived"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; productId: string }> }
) {
  const user = await requireUser();
  const { projectId, productId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const product = await resolveProduct(projectId, productId);
  if (!product) return err("NOT_FOUND", "محصول یافت نشد.", 404);

  let parsed;
  try {
    parsed = updateSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  const updated = await db.product.update({
    where: { id: productId },
    data: {
      ...(parsed.name ? { name: parsed.name } : {}),
      ...(parsed.description !== undefined ? { description: parsed.description } : {}),
      ...(parsed.status ? { status: parsed.status } : {}),
    },
  });

  await recordAudit({
    actorId: user.id,
    action: "product.update",
    resourceType: "product",
    resourceId: productId,
    organizationId: ctx.organization.id,
    projectId,
    request: req,
    metadata: parsed,
  });

  return ok({ product: updated });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; productId: string }> }
) {
  const user = await requireUser();
  const { projectId, productId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "admin");
  if (denied) return denied;

  const product = await resolveProduct(projectId, productId);
  if (!product) return err("NOT_FOUND", "محصول یافت نشد.", 404);

  const plans = await db.plan.findMany({
    where: { productId },
    select: { id: true },
  });
  const planIds = plans.map((p) => p.id);
  const [subscriptions, purchases, balances] = await Promise.all([
    db.subscription.count({ where: { planId: { in: planIds } } }),
    db.purchase.count({ where: { planId: { in: planIds } } }),
    db.entitlementBalance.count({ where: { planId: { in: planIds } } }),
  ]);
  if (subscriptions + purchases + balances > 0) {
    return err(
      "PRODUCT_IN_USE",
      "این محصول خرید، اشتراک یا موجودی فعال دارد. برای حذف، ابتدا آن را بایگانی کنید.",
      409
    );
  }

  await db.product.delete({ where: { id: productId } });

  await recordAudit({
    actorId: user.id,
    action: "product.delete",
    resourceType: "product",
    resourceId: productId,
    organizationId: ctx.organization.id,
    projectId,
    request: req,
    metadata: { code: product.code, name: product.name },
  });

  return ok({ ok: true });
}
