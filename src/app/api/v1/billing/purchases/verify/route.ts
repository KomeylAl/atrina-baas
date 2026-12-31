import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { resolveDataPlaneContext, resolveProjectUser, rejectCredentialScope } from "@/lib/auth/project/data-plane";
import { environmentAllowsStoreSimulation } from "@/lib/billing/sandbox";
import {
  applyVerifiedPurchase,
  PlanNotFoundError,
  PurchaseClaimedError,
  type ProductType,
} from "@/lib/billing";
import { isSubscriptionPlan } from "@/lib/billing/period";
import { BillingConfigKeyError, openStoreConfig, type BazaarLiveConfig, type MyketLiveConfig } from "@/lib/billing/store-config";
import {
  isDemoPurchaseToken,
  verifyCafeBazaarPurchase,
  verifyDemoPurchase,
  verifyMyketPurchase,
} from "@/lib/billing/store-verify";
import { checkRateLimitOrError } from "@/lib/security/rate-limit";
import { err, ok } from "@/lib/api/response";
import { logger } from "@/lib/observability/logger";
import { z } from "zod";

/**
 * The client only sends the store token and the store product id.
 *
 * The plan and the product type are resolved on the server through
 * ProviderProduct, so a client cannot claim a cheaper SKU grants a more
 * expensive plan, and cannot pick "inapp" to bypass subscription expiry.
 */
const schema = z.object({
  provider: z.enum(["cafebazaar", "myket"]),
  purchaseToken: z.string().min(1).max(4096),
  storeProductId: z.string().min(1).max(128),
  /**
   * Deprecated. Accepted for older SDKs, but it must match the server-side
   * mapping; sending a foreign plan id is rejected.
   */
  planId: z.string().min(1).optional(),
  /** Deprecated and ignored; the plan decides the product type. */
  productType: z.unknown().optional(),
});

function firstIssue(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "ورودی نامعتبر";
  return "ورودی نامعتبر";
}

// POST /api/v1/billing/purchases/verify
export async function POST(req: NextRequest) {
  const { ctx } = await resolveDataPlaneContext();
  if (!ctx) return err("UNAUTHORIZED", "کلید API نامعتبر.", 401);
  const scopeDenied = rejectCredentialScope(ctx.credential, "write");
  if (scopeDenied) return scopeDenied;

  const { user } = await resolveProjectUser(ctx);
  if (!user) return err("UNAUTHORIZED", "نشست کاربر نامعتبر.", 401);

  // A verification attempt is a paid, externally visible operation.
  const rl = await checkRateLimitOrError(
    `${ctx.credential.id}:user:${user.id}`,
    "billing.verify",
    20,
    60_000
  );
  if (rl) return rl;

  let parsed: z.infer<typeof schema>;
  try {
    parsed = schema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstIssue(e), 422);
  }

  // The SKU must be mapped to a plan for this exact environment.
  const mapping = await db.providerProduct.findFirst({
    where: {
      environmentId: ctx.environment.id,
      provider: parsed.provider,
      storeProductId: parsed.storeProductId,
      status: "active",
    },
    include: { plan: { include: { product: true } } },
  });
  if (!mapping) {
    return err(
      "PRODUCT_NOT_MAPPED",
      "این شناسه محصول فروشگاه در پنل به هیچ طرحی متصل نشده است.",
      422
    );
  }

  const plan = mapping.plan;
  if (parsed.planId && parsed.planId !== plan.id) {
    return err("PLAN_MISMATCH", "طرح ارسالی با محصول فروشگاه هم‌خوانی ندارد.", 422);
  }
  if (plan.status !== "active" || plan.product.status !== "active") {
    return err("PLAN_INACTIVE", "این طرح در حال حاضر قابل خرید نیست.", 409);
  }

  const productType: ProductType = isSubscriptionPlan(plan) ? "subscription" : "inapp";
  const allowSimulation = environmentAllowsStoreSimulation(ctx.environment.type);

  let verification;
  try {
    verification = await verifyAgainstStore({
      environmentId: ctx.environment.id,
      provider: parsed.provider,
      storeProductId: parsed.storeProductId,
      purchaseToken: parsed.purchaseToken,
      productType,
      allowSimulation,
    });
  } catch (error) {
    if (error instanceof BillingConfigKeyError) {
      return err("STORE_NOT_CONFIGURED", "کلید BILLING_CONFIG_KEY روی سرور تنظیم نشده.", 503);
    }
    logger.warn("store verification failed", {
      module: "billing",
      projectId: ctx.project.id,
      environmentId: ctx.environment.id,
      errorMessage: error instanceof Error ? error.name : "store error",
    });
    return err("STORE_UNAVAILABLE", "فروشگاه الان پاسخ نداد. کمی بعد دوباره تلاش کنید.", 502);
  }
  if (verification.rawPayload?.reason === "simulation_disabled") {
    return err("STORE_SIMULATION_DISABLED", "توکن آزمایشی فقط در محیط توسعه یا پیش‌تولید قبول می‌شود.", 403);
  }
  if (verification.rawPayload?.reason === "not_configured") {
    return err("STORE_NOT_CONFIGURED", "برای این محیط، نام بسته و کلید فروشگاه را در بخش فروشگاه‌ها ذخیره کنید.", 409);
  }
  if (verification.rawPayload?.reason === "store_unavailable") {
    return err("STORE_UNAVAILABLE", "فروشگاه الان پاسخ نداد. کمی بعد دوباره تلاش کنید.", 502);
  }

  if (!verification.ok) {
    // Record rejected purchase attempt for audit
    await db.purchase.create({
      data: {
        projectId: ctx.project.id,
        environmentId: ctx.environment.id,
        projectUserId: user.id,
        provider: parsed.provider,
        providerPurchaseToken: parsed.purchaseToken,
        providerProductId: parsed.storeProductId,
        planId: plan.id,
        status: "rejected",
        rawPayload: compactPayload(verification.rawPayload),
      },
    }).catch(() => undefined);
    const message = verification.status === "expired"
      ? "اشتراک در فروشگاه منقضی شده است."
      : verification.status === "not_found"
        ? "این خرید در فروشگاه پیدا نشد."
        : "خرید توسط فروشگاه رد شد.";
    return err("PURCHASE_REJECTED", message, 422);
  }

  // Store-provided anchors keep renewals distinct while staying idempotent for
  // retries. Simulated tokens have no store timestamps: one token grants once.
  const simulated = verification.rawPayload?.simulated === true;
  const periodAnchor = productType === "subscription"
    ? verification.periodEnd ?? (simulated ? null : verification.purchasedAt ?? null)
    : null;

  try {
    const result = await applyVerifiedPurchase({
      projectUserId: user.id,
      projectId: ctx.project.id,
      environmentId: ctx.environment.id,
      planId: plan.id,
      productType,
      provider: parsed.provider,
      providerTransactionId: verification.providerTransactionId ?? parsed.purchaseToken,
      providerPurchaseToken: parsed.purchaseToken,
      providerProductId: parsed.storeProductId,
      amount: verification.amount,
      currency: verification.currency,
      purchasedAt: verification.purchasedAt,
      periodEnd: verification.periodEnd,
      periodAnchor,
      rawPayload: verification.rawPayload,
      request: req,
    });

    return ok({
      ok: true,
      status: result.status,
      subscriptionId: result.subscriptionId,
      planCode: plan.code,
      productType,
      periodEnd: result.periodEnd,
      alreadyProcessed: result.alreadyProcessed,
    });
  } catch (error) {
    if (error instanceof PurchaseClaimedError) {
      return err(
        "PURCHASE_ALREADY_CLAIMED",
        "این خرید قبلاً برای حساب دیگری ثبت شده است. برای بازیابی خرید با پشتیبانی تماس بگیرید.",
        409
      );
    }
    if (error instanceof PlanNotFoundError) {
      return err("NOT_FOUND", "طرح یافت نشد.", 404);
    }
    logger.error("apply purchase failed", {
      module: "billing",
      projectId: ctx.project.id,
      environmentId: ctx.environment.id,
      errorMessage: error instanceof Error ? error.name : "unknown",
    });
    return err("INTERNAL_ERROR", "ثبت خرید با خطا مواجه شد. لطفاً دوباره تلاش کنید.", 500);
  }
}

async function verifyAgainstStore(input: {
  environmentId: string;
  provider: "cafebazaar" | "myket";
  storeProductId: string;
  purchaseToken: string;
  productType: ProductType;
  allowSimulation: boolean;
}) {
  if (isDemoPurchaseToken(input.purchaseToken)) {
    if (!input.allowSimulation) {
      return { ok: false as const, status: "rejected" as const, rawPayload: { reason: "simulation_disabled" } };
    }
    return verifyDemoPurchase(input.provider, input.purchaseToken, input.storeProductId);
  }

  const row = await db.billingProvider.findFirst({
    where: { environmentId: input.environmentId, provider: input.provider, status: "active" },
    orderBy: { createdAt: "desc" },
  });
  if (!row) return { ok: false as const, status: "rejected" as const, rawPayload: { reason: "not_configured" } };

  let config;
  try {
    config = openStoreConfig(row.configurationEnc, input.provider);
  } catch (error) {
    if (error instanceof BillingConfigKeyError) throw error;
    return { ok: false as const, status: "rejected" as const, rawPayload: { reason: "not_configured" } };
  }
  if (config.mode !== "live") {
    return { ok: false as const, status: "rejected" as const, rawPayload: { reason: "not_configured" } };
  }

  if (input.provider === "cafebazaar") {
    return verifyCafeBazaarPurchase({
      config: config as BazaarLiveConfig,
      cacheKey: row.id,
      storeProductId: input.storeProductId,
      purchaseToken: input.purchaseToken,
      productType: input.productType,
    });
  }
  return verifyMyketPurchase({
    config: config as MyketLiveConfig,
    storeProductId: input.storeProductId,
    purchaseToken: input.purchaseToken,
  });
}

function compactPayload(payload: Record<string, unknown> | undefined): string | null {
  if (!payload) return null;
  const text = JSON.stringify(payload);
  return text.length > 4000 ? text.slice(0, 4000) : text;
}
