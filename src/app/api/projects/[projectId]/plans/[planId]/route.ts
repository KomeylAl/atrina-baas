import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { err, ok } from "@/lib/api/response";
import { z } from "zod";
import { firstZodIssue } from "@/lib/api/zod";

async function resolvePlan(projectId: string, planId: string) {
  const plan = await db.plan.findUnique({
    where: { id: planId },
    include: { product: { select: { projectId: true, name: true } } },
  });
  if (!plan || plan.product.projectId !== projectId) return null;
  return plan;
}

const updateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  billingType: z.enum(["subscription", "one_time"]).optional(),
  consumable: z.boolean().optional(),
  billingPeriodUnit: z.enum(["day", "week", "month", "year"]).optional(),
  billingPeriodCount: z.number().int().min(1).max(100).optional(),
  price: z.number().int().min(0).optional(),
  currency: z.string().min(2).max(8).optional(),
  status: z.enum(["active", "archived"]).optional(),
  features: z.record(z.string(), z.unknown()).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; planId: string }> }
) {
  const user = await requireUser();
  const { projectId, planId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const plan = await resolvePlan(projectId, planId);
  if (!plan) return err("NOT_FOUND", "طرح یافت نشد.", 404);

  let parsed;
  try {
    parsed = updateSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  const nextBillingType = parsed.billingType ?? plan.billingType;
  const nextConsumable = parsed.consumable ?? plan.consumable;
  if (nextConsumable && nextBillingType !== "one_time") {
    return err("VALIDATION_ERROR", "طرح مصرفی فقط می‌تواند از نوع خرید یک‌بارمصرف باشد.", 422);
  }

  const updated = await db.plan.update({
    where: { id: planId },
    data: {
      ...(parsed.name ? { name: parsed.name } : {}),
      ...(parsed.billingType ? { billingType: parsed.billingType } : {}),
      ...(parsed.consumable !== undefined
        ? { consumable: nextBillingType === "one_time" ? parsed.consumable : false }
        : parsed.billingType === "subscription"
          ? { consumable: false }
          : {}),
      ...(parsed.billingPeriodUnit ? { billingPeriodUnit: parsed.billingPeriodUnit } : {}),
      ...(parsed.billingPeriodCount !== undefined
        ? { billingPeriodCount: parsed.billingPeriodCount }
        : {}),
      ...(parsed.price !== undefined ? { price: parsed.price } : {}),
      ...(parsed.currency ? { currency: parsed.currency } : {}),
      ...(parsed.status ? { status: parsed.status } : {}),
      ...(parsed.features !== undefined
        ? { features: (parsed.features ?? undefined) as Prisma.InputJsonValue | undefined }
        : {}),
    },
  });

  await recordAudit({
    actorId: user.id,
    action: "plan.update",
    resourceType: "plan",
    resourceId: planId,
    organizationId: ctx.organization.id,
    projectId,
    request: req,
    metadata: parsed,
  });

  return ok({ plan: updated });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; planId: string }> }
) {
  const user = await requireUser();
  const { projectId, planId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "admin");
  if (denied) return denied;

  const plan = await resolvePlan(projectId, planId);
  if (!plan) return err("NOT_FOUND", "طرح یافت نشد.", 404);

  const [subscriptions, purchases, balances] = await Promise.all([
    db.subscription.count({ where: { planId } }),
    db.purchase.count({ where: { planId } }),
    db.entitlementBalance.count({ where: { planId } }),
  ]);
  if (subscriptions + purchases + balances > 0) {
    return err(
      "PLAN_IN_USE",
      "این طرح خرید، اشتراک یا موجودی فعال دارد. برای حذف، ابتدا آن را بایگانی کنید.",
      409
    );
  }

  await db.plan.delete({ where: { id: planId } });

  await recordAudit({
    actorId: user.id,
    action: "plan.delete",
    resourceType: "plan",
    resourceId: planId,
    organizationId: ctx.organization.id,
    projectId,
    request: req,
    metadata: { code: plan.code, name: plan.name, product: plan.product.name },
  });

  return ok({ ok: true });
}
