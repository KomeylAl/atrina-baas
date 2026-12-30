import { db } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hashSecret } from "@/lib/security/crypto";
import { emitWebhookEvent } from "@/lib/webhooks/deliver";
import {
  computePeriodEnd,
  isSubscriptionPlan,
  resolveSubscriptionPeriod,
  type ResolvedPeriod,
} from "@/lib/billing/period";

export { computePeriodEnd } from "@/lib/billing/period";

export type ProductType = "inapp" | "subscription";

export type ApplyVerifiedPurchaseInput = {
  projectUserId: string;
  projectId: string;
  environmentId: string;
  planId: string;
  /** Derived from the plan on the server. Never taken from the client. */
  productType: ProductType;
  provider: string;
  providerTransactionId?: string | null;
  providerPurchaseToken: string;
  providerProductId?: string | null;
  amount?: number | null;
  currency?: string | null;
  purchasedAt?: Date | null;
  /** The store's authoritative period end, when it reports one (Bazaar). */
  periodEnd?: Date | null;
  /**
   * Stable anchor for the purchased period. Renewals of a subscription token
   * share the token, so the anchor is what makes each renewal distinct.
   */
  periodAnchor?: Date | null;
  rawPayload?: Record<string, unknown> | null;
  request?: Request;
  now?: Date;
};

export type ApplyVerifiedPurchaseResult = {
  subscriptionId: string | null;
  status: string;
  /** True when this call created the purchase row. */
  created: boolean;
  /** True when the same store purchase had already been applied. */
  alreadyProcessed: boolean;
  periodEnd: Date | null;
};

/** The store token is already bound to another project user. */
export class PurchaseClaimedError extends Error {
  constructor() {
    super("PURCHASE_TOKEN_ALREADY_CLAIMED");
    this.name = "PurchaseClaimedError";
  }
}

export class PlanNotFoundError extends Error {
  constructor() {
    super("PLAN_NOT_FOUND");
    this.name = "PlanNotFoundError";
  }
}

/**
 * Build the dedupe key for a store purchase.
 *
 * A subscription token stays the same across renewals, so the key must include
 * the purchased period. The token itself is hashed: it keeps the unique index
 * small and avoids storing a second copy of the raw token.
 */
export function buildPurchaseIdempotencyKey(input: {
  provider: string;
  providerTransactionId?: string | null;
  productType: ProductType;
  periodAnchor?: Date | null;
}): string | null {
  const token = input.providerTransactionId?.trim();
  if (!token) return null;
  const scope =
    input.productType === "subscription"
      ? String(input.periodAnchor?.getTime() ?? "open")
      : "once";
  return `v1:${hashSecret(`${input.provider}:${scope}:${token}`)}`;
}

/**
 * Apply a verified purchase to a user's subscription state, idempotently.
 *
 * - Runs inside a transaction with a per-(user, plan) advisory lock, so two
 *   concurrent verifications cannot create two subscriptions.
 * - Replaying a token that belongs to another user is rejected.
 * - Renewals extend the running period instead of resetting it.
 */
export async function applyVerifiedPurchase(
  input: ApplyVerifiedPurchaseInput
): Promise<ApplyVerifiedPurchaseResult> {
  const plan = await db.plan.findUnique({
    where: { id: input.planId },
    include: {
      product: true,
      planEntitlements: { include: { entitlement: true } },
    },
  });
  if (!plan || plan.product.projectId !== input.projectId) throw new PlanNotFoundError();

  const now = input.now ?? new Date();
  const purchasedAt = input.purchasedAt ?? now;
  const isRecurring = input.productType === "subscription" && isSubscriptionPlan(plan);
  const productType: ProductType = isRecurring ? "subscription" : "inapp";

  const idempotencyKey = buildPurchaseIdempotencyKey({
    provider: input.provider,
    providerTransactionId: input.providerTransactionId,
    productType,
    periodAnchor: input.periodAnchor ?? input.periodEnd ?? null,
  });

  const outcome = await db.$transaction(async (tx) => {
    // Serialize concurrent purchases for the same user + plan.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`atrina:sub:${input.projectUserId}:${input.planId}`}))`;

    if (idempotencyKey) {
      const existing = await tx.purchase.findFirst({
        where: { provider: input.provider, idempotencyKey },
        include: { subscription: true },
      });
      if (existing) {
        if (existing.projectUserId !== input.projectUserId) {
          throw new PurchaseClaimedError();
        }
        return {
          purchaseId: existing.id,
          subscriptionId: existing.subscriptionId,
          status: existing.subscription?.status ?? "purchased",
          periodEnd: existing.subscription?.currentPeriodEnd ?? null,
          created: false,
          extended: false,
        };
      }
    }

    let subscription = isRecurring
      ? await tx.subscription.findFirst({
          where: { projectUserId: input.projectUserId, planId: input.planId },
          orderBy: { createdAt: "asc" },
        })
      : null;

    let period: ResolvedPeriod | null = null;
    if (isRecurring) {
      period = resolveSubscriptionPeriod({
        plan,
        purchasedAt,
        storePeriodEnd: input.periodEnd,
        existingPeriodEnd: subscription?.currentPeriodEnd ?? null,
        now,
      });
    }

    const subscriptionStatus = !period
      ? "purchased"
      : period.end.getTime() > now.getTime()
        ? "active"
        : "expired";

    const purchase = await tx.purchase.create({
      data: {
        projectId: input.projectId,
        environmentId: input.environmentId,
        projectUserId: input.projectUserId,
        provider: input.provider,
        providerTransactionId: input.providerTransactionId ?? null,
        providerPurchaseToken: input.providerPurchaseToken,
        providerProductId: input.providerProductId ?? null,
        planId: input.planId,
        status: "verified",
        amount: input.amount ?? null,
        currency: input.currency ?? null,
        idempotencyKey,
        purchasedAt,
        verifiedAt: now,
        rawPayload: input.rawPayload ? JSON.stringify(input.rawPayload) : null,
      },
    });

    if (subscription && period) {
      subscription = await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          environmentId: input.environmentId,
          provider: input.provider,
          status: subscriptionStatus,
          providerSubscriptionId: input.providerPurchaseToken,
          ...(period.unchanged
            ? {}
            : {
                currentPeriodStart: period.start,
                currentPeriodEnd: period.end,
                cancelAtPeriodEnd: false,
              }),
        },
      });
    } else if (period) {
      subscription = await tx.subscription.create({
        data: {
          projectId: input.projectId,
          environmentId: input.environmentId,
          projectUserId: input.projectUserId,
          planId: input.planId,
          provider: input.provider,
          status: subscriptionStatus,
          currentPeriodStart: period.start,
          currentPeriodEnd: period.end,
          cancelAtPeriodEnd: false,
          providerSubscriptionId: input.providerPurchaseToken,
        },
      });
    }

    if (subscription) {
      await tx.purchase.update({
        where: { id: purchase.id },
        data: { subscriptionId: subscription.id },
      });
      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: subscription.id,
          eventType: period?.extended ? "subscription.renewed" : "purchase.verified",
          source: input.provider,
          idempotencyKey,
          payloadRedacted: JSON.stringify({
            purchaseId: purchase.id,
            planId: input.planId,
            status: subscriptionStatus,
          }),
          processedAt: now,
        },
      });
    }

    // Consumable one-time purchase: add the granted quantity to the balance.
    if (productType === "inapp" && plan.consumable) {
      for (const pe of plan.planEntitlements) {
        const grant = numericEntitlementValue(pe.value);
        if (grant <= 0) continue;
        await tx.entitlementBalance.upsert({
          where: {
            projectUserId_planId_entitlementId: {
              projectUserId: input.projectUserId,
              planId: plan.id,
              entitlementId: pe.entitlementId,
            },
          },
          create: {
            projectUserId: input.projectUserId,
            planId: plan.id,
            entitlementId: pe.entitlementId,
            balance: grant,
          },
          update: { balance: { increment: grant } },
        });
      }
    }

    return {
      purchaseId: purchase.id,
      subscriptionId: subscription?.id ?? null,
      status: subscriptionStatus,
      periodEnd: period?.end ?? null,
      created: true,
      extended: Boolean(period?.extended),
    };
  });

  if (outcome.created && input.request) {
    await recordAudit({
      actorType: "api_credential",
      action: "purchase.verified",
      resourceType: "purchase",
      resourceId: outcome.purchaseId,
      projectId: input.projectId,
      environmentId: input.environmentId,
      request: input.request,
      metadata: {
        provider: input.provider,
        planId: input.planId,
        productType,
        status: outcome.status,
      },
    });
  }

  if (outcome.created) {
    emitWebhookEvent({
      projectId: input.projectId,
      environmentId: input.environmentId,
      eventType: outcome.extended ? "subscription.renewed" : "purchase.verified",
      payload: {
        purchaseId: outcome.purchaseId,
        subscriptionId: outcome.subscriptionId,
        planId: input.planId,
        provider: input.provider,
        status: outcome.status,
        periodEnd: outcome.periodEnd,
        projectUserId: input.projectUserId,
      },
    });
  }

  return {
    subscriptionId: outcome.subscriptionId,
    status: outcome.status,
    created: outcome.created,
    alreadyProcessed: !outcome.created,
    periodEnd: outcome.periodEnd,
  };
}

/**
 * Resolve a user's effective entitlements.
 *
 * - Active subscriptions grant their plan entitlements while the paid period is
 *   still running.
 * - Verified one-time (non-consumable) purchases grant their plan entitlements
 *   permanently, until the purchase is refunded.
 * - Consumable one-time purchases contribute a running balance.
 */
export async function resolveEntitlements(
  projectUserId: string,
  now: Date = new Date()
): Promise<Array<{ code: string; name: string; value: unknown }>> {
  const [subs, oneTime, balances] = await Promise.all([
    db.subscription.findMany({
      where: { projectUserId, status: "active", currentPeriodEnd: { gte: now } },
      include: {
        plan: {
          include: {
            planEntitlements: { include: { entitlement: true } },
          },
        },
      },
    }),
    db.purchase.findMany({
      where: {
        projectUserId,
        status: "verified",
        plan: { billingType: "one_time", consumable: false },
      },
      include: {
        plan: {
          include: {
            planEntitlements: { include: { entitlement: true } },
          },
        },
      },
    }),
    db.entitlementBalance.findMany({
      where: { projectUserId, balance: { gt: 0 } },
      include: { entitlement: true },
    }),
  ]);

  const result: Array<{ code: string; name: string; value: unknown }> = [];
  const seen = new Set<string>();
  const add = (planEntitlements: Array<{ entitlement: { code: string; name: string }; value: string }>) => {
    for (const pe of planEntitlements) {
      if (seen.has(pe.entitlement.code)) continue;
      seen.add(pe.entitlement.code);
      let value: unknown = true;
      try {
        value = JSON.parse(pe.value);
      } catch {
        value = pe.value;
      }
      result.push({ code: pe.entitlement.code, name: pe.entitlement.name, value });
    }
  };

  for (const s of subs) add(s.plan.planEntitlements);
  for (const p of oneTime) {
    if (p.plan) add(p.plan.planEntitlements);
  }

  // Consumable balances: aggregate by entitlement code.
  const balanceByCode = new Map<string, bigint>();
  for (const b of balances) {
    balanceByCode.set(b.entitlement.code, (balanceByCode.get(b.entitlement.code) ?? 0n) + b.balance);
  }
  for (const [code, balance] of balanceByCode) {
    if (seen.has(code)) continue;
    seen.add(code);
    const ent = balances.find((b) => b.entitlement.code === code)?.entitlement;
    result.push({ code, name: ent?.name ?? code, value: Number(balance) });
  }

  return result;
}

/** Parse a plan entitlement value into a non-negative integer grant. */
function numericEntitlementValue(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * Consume a quantity of a consumable entitlement.
 *
 * Decrements the user's aggregate balance across all plans that grant the
 * entitlement code. Serialized with an advisory lock so concurrent consumes
 * cannot overspend.
 */
export async function consumeEntitlement(
  projectUserId: string,
  code: string,
  amount: number
): Promise<{ ok: boolean; remaining: number }> {
  const toConsume = BigInt(Math.max(0, Math.floor(amount)));
  if (toConsume <= 0n) {
    return { ok: false, remaining: -1 };
  }

  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`atrina:consume:${projectUserId}:${code}`}))`;

    const balances = await tx.entitlementBalance.findMany({
      where: { projectUserId, balance: { gt: 0 }, entitlement: { code } },
      orderBy: { updatedAt: "asc" },
    });
    const total = balances.reduce((sum, b) => sum + b.balance, 0n);
    if (total < toConsume) {
      return { ok: false, remaining: Number(total) };
    }

    let remaining = toConsume;
    for (const b of balances) {
      if (remaining <= 0n) break;
      const take = b.balance < remaining ? b.balance : remaining;
      await tx.entitlementBalance.update({
        where: { id: b.id },
        data: { balance: { decrement: take } },
      });
      remaining -= take;
    }
    return { ok: true, remaining: Number(total - toConsume) };
  });
}
