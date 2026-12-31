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

const createSchema = z.object({
  productId: z.string().min(1),
  code: z.string().min(2).max(60).regex(/^[a-zA-Z_][a-zA-Z0-9_-]*$/),
  name: z.string().min(2).max(120),
  billingType: z.enum(["subscription", "one_time"]).default("subscription"),
  consumable: z.boolean().optional(),
  billingPeriodUnit: z.enum(["day", "week", "month", "year"]),
  billingPeriodCount: z.number().int().min(1).max(100),
  price: z.number().int().min(0),
  currency: z.string().min(2).max(8).default("IRR"),
  features: z.record(z.string(), z.unknown()).optional(),
  entitlements: z.array(z.object({ code: z.string(), value: z.unknown() })).default([]),
});

export async function POST(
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
    parsed = createSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }
  const consumable = parsed.billingType === "one_time" ? Boolean(parsed.consumable) : false;
  if (parsed.consumable && parsed.billingType !== "one_time") {
    return err("VALIDATION_ERROR", "طرح مصرفی فقط می‌تواند از نوع خرید یک‌بارمصرف باشد.", 422);
  }

  // Verify product belongs to project
  const product = await db.product.findUnique({ where: { id: parsed.productId } });
  if (!product || product.projectId !== projectId) return err("NOT_FOUND", "محصول یافت نشد.", 404);

  const existing = await db.plan.findUnique({
    where: { productId_code: { productId: product.id, code: parsed.code } },
  });
  if (existing) return err("CODE_IN_USE", "کد طرح تکراری است.", 409);

  // Create plan + entitlements
  const plan = await db.plan.create({
    data: {
      productId: product.id,
      code: parsed.code,
      name: parsed.name,
      billingType: parsed.billingType,
      consumable,
      billingPeriodUnit: parsed.billingPeriodUnit,
      billingPeriodCount: parsed.billingPeriodCount,
      price: parsed.price,
      currency: parsed.currency,
      features: (parsed.features ?? undefined) as Prisma.InputJsonValue | undefined,
      status: "active",
    },
  });

  // Attach entitlements
  for (const e of parsed.entitlements) {
    let ent = await db.entitlement.findUnique({
      where: { projectId_code: { projectId, code: e.code } },
    });
    if (!ent) {
      ent = await db.entitlement.create({
        data: { projectId, code: e.code, name: e.code, valueType: "boolean" },
      });
    }
    await db.planEntitlement.create({
      data: {
        planId: plan.id,
        entitlementId: ent.id,
        value: JSON.stringify(e.value ?? true),
      },
    }).catch(() => undefined); // ignore duplicates
  }

  await recordAudit({
    actorId: user.id,
    action: "plan.create",
    resourceType: "plan",
    resourceId: plan.id,
    organizationId: ctx.organization.id,
    projectId,
    request: req,
    metadata: { code: plan.code, name: plan.name, productId: product.id },
  });

  return ok({ plan });
}
