import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { err, ok } from "@/lib/api/response";
import { z } from "zod";

/**
 * Store product mappings.
 *
 * A purchase is accepted only when the store SKU is mapped to one of the
 * project's plans for the exact environment the request came from.
 */

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const user = await requireUser();
  const { projectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);

  const url = new URL(req.url);
  const envId = url.searchParams.get("envId");

  const mappings = await db.providerProduct.findMany({
    where: {
      ...(envId ? { environmentId: envId } : {}),
      plan: { product: { projectId } },
    },
    include: {
      plan: { select: { id: true, code: true, name: true, billingType: true } },
    },
    orderBy: { storeProductId: "asc" },
  });

  const envIds = [...new Set(mappings.map((m) => m.environmentId))];
  const environments = await db.environment.findMany({
    where: { id: { in: envIds } },
    select: { id: true, name: true },
  });
  const envMap = new Map(environments.map((e) => [e.id, e.name]));

  return ok({
    mappings: mappings.map((m) => ({
      id: m.id,
      provider: m.provider,
      storeProductId: m.storeProductId,
      environmentId: m.environmentId,
      environmentName: envMap.get(m.environmentId) ?? null,
      status: m.status,
      plan: m.plan,
    })),
  });
}

const createSchema = z.object({
  planId: z.string().min(1),
  provider: z.enum(["cafebazaar", "myket"]),
  environmentId: z.string().min(1),
  storeProductId: z.string().min(1).max(128).regex(/^[A-Za-z0-9._-]+$/, "شناسه محصول فروشگاه نامعتبر است"),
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

  let parsed: z.infer<typeof createSchema>;
  try {
    parsed = createSchema.parse(await req.json());
  } catch (e) {
    const message = e instanceof z.ZodError ? e.issues[0]?.message : null;
    return err("VALIDATION_ERROR", message ?? "ورودی نامعتبر", 422);
  }

  const plan = await db.plan.findUnique({
    where: { id: parsed.planId },
    include: { product: { select: { projectId: true } } },
  });
  if (!plan || plan.product.projectId !== projectId) {
    return err("NOT_FOUND", "طرح یافت نشد.", 404);
  }

  const env = await db.environment.findUnique({ where: { id: parsed.environmentId } });
  if (!env || env.projectId !== projectId) {
    return err("NOT_FOUND", "محیط یافت نشد.", 404);
  }

  const skuTaken = await db.providerProduct.findFirst({
    where: {
      environmentId: env.id,
      provider: parsed.provider,
      storeProductId: parsed.storeProductId,
    },
  });
  if (skuTaken) {
    return err("SKU_IN_USE", "این شناسه محصول قبلاً برای همین فروشگاه و محیط ثبت شده است.", 409);
  }

  const planTaken = await db.providerProduct.findFirst({
    where: {
      planId: plan.id,
      provider: parsed.provider,
      environmentId: env.id,
    },
  });
  if (planTaken) {
    return err("PLAN_ALREADY_MAPPED", "برای این طرح در همین فروشگاه و محیط قبلاً یک محصول ثبت شده است.", 409);
  }

  const mapping = await db.providerProduct.create({
    data: {
      planId: plan.id,
      provider: parsed.provider,
      environmentId: env.id,
      storeProductId: parsed.storeProductId,
      status: "active",
    },
  });

  return ok({
    mapping: {
      id: mapping.id,
      provider: mapping.provider,
      storeProductId: mapping.storeProductId,
      environmentId: mapping.environmentId,
      environmentName: env.name,
      status: mapping.status,
      plan: {
        id: plan.id,
        code: plan.code,
        name: plan.name,
        billingType: plan.billingType,
      },
    },
  });
}
