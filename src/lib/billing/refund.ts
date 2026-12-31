import { db } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { emitWebhookEvent } from "@/lib/webhooks/deliver";
import { logger } from "@/lib/observability/logger";

export class PurchaseNotFoundError extends Error {
  constructor() {
    super("PURCHASE_NOT_FOUND");
    this.name = "PurchaseNotFoundError";
  }
}

export class SubscriptionNotFoundError extends Error {
  constructor() {
    super("SUBSCRIPTION_NOT_FOUND");
    this.name = "SubscriptionNotFoundError";
  }
}

export type RefundContext = {
  projectId: string;
  actorType?: "platform_user" | "api_credential" | "system";
  actorId?: string | null;
  reason?: string | null;
  request?: Request | null;
  now?: Date;
};

/**
 * Revoke a subscription (e.g. after a refund in the store console).
 *
 * Sets the subscription to `refunded`, marks its verified purchases as
 * refunded, and records a `subscription.refunded` event. Once refunded, the
 * subscription no longer contributes entitlements.
 */
export async function refundSubscription(
  subscriptionId: string,
  ctx: RefundContext
): Promise<{ status: string }> {
  const now = ctx.now ?? new Date();
  const sub = await db.subscription.findUnique({
    where: { id: subscriptionId },
    select: { id: true, projectId: true, status: true, environmentId: true, projectUserId: true },
  });
  if (!sub || sub.projectId !== ctx.projectId) throw new SubscriptionNotFoundError();
  if (sub.status === "refunded") return { status: sub.status };

  await db.$transaction(async (tx) => {
    await tx.subscription.update({
      where: { id: subscriptionId },
      data: { status: "refunded", cancelAtPeriodEnd: false },
    });
    await tx.purchase.updateMany({
      where: { subscriptionId, status: "verified" },
      data: { status: "refunded" },
    });
    await tx.subscriptionEvent.create({
      data: {
        subscriptionId,
        eventType: "subscription.refunded",
        source: "dashboard",
        processedAt: now,
        occurredAt: now,
        payloadRedacted: JSON.stringify({
          reason: ctx.reason ?? "manual_refund",
          actor: ctx.actorId ?? null,
        }),
      },
    });
  });

  if (ctx.request) {
    await recordAudit({
      actorType: ctx.actorType ?? "platform_user",
      actorId: ctx.actorId,
      action: "subscription.refunded",
      resourceType: "subscription",
      resourceId: subscriptionId,
      projectId: ctx.projectId,
      request: ctx.request,
      metadata: { reason: ctx.reason ?? null },
    });
  }

  logger.info("subscription refunded", {
    module: "billing",
    projectId: ctx.projectId,
    subscriptionId,
  });

  emitWebhookEvent({
    projectId: ctx.projectId,
    environmentId: sub.environmentId,
    eventType: "subscription.refunded",
    payload: { subscriptionId, projectUserId: sub.projectUserId, reason: ctx.reason ?? null },
  });
  return { status: "refunded" };
}

/**
 * Refund a single one-time purchase.
 *
 * Marks the purchase `refunded`, which removes any permanent entitlement it
 * granted. Rejected when the purchase belongs to a subscription (those are
 * refunded through `refundSubscription`).
 */
export async function refundPurchase(
  purchaseId: string,
  ctx: RefundContext
): Promise<{ status: string }> {
  const now = ctx.now ?? new Date();
  const purchase = await db.purchase.findUnique({
    where: { id: purchaseId },
    include: {
      plan: {
        select: {
          consumable: true,
          planEntitlements: { select: { entitlementId: true, value: true } },
        },
      },
    },
  });
  if (!purchase || purchase.projectId !== ctx.projectId) throw new PurchaseNotFoundError();
  if (purchase.status === "refunded") return { status: purchase.status };
  if (purchase.subscriptionId) {
    throw new PurchaseNotFoundError();
  }

  const wasVerified = purchase.status === "verified";

  await db.$transaction(async (tx) => {
    await tx.purchase.update({
      where: { id: purchaseId },
      data: { status: "refunded" },
    });

    // Consumable purchases granted credits at verification time; reverse the
    // grant on refund (never below zero).
    if (wasVerified && purchase.plan?.consumable) {
      for (const pe of purchase.plan.planEntitlements) {
        const grant = numericGrant(pe.value);
        if (grant <= 0) continue;
        const row = await tx.entitlementBalance.findUnique({
          where: {
            projectUserId_planId_entitlementId: {
              projectUserId: purchase.projectUserId,
              planId: purchase.planId!,
              entitlementId: pe.entitlementId,
            },
          },
        });
        if (!row) continue;
        const next = row.balance > BigInt(grant) ? row.balance - BigInt(grant) : 0n;
        await tx.entitlementBalance.update({
          where: { id: row.id },
          data: { balance: next },
        });
      }
    }
  });

  if (ctx.request) {
    await recordAudit({
      actorType: ctx.actorType ?? "platform_user",
      actorId: ctx.actorId,
      action: "purchase.refunded",
      resourceType: "purchase",
      resourceId: purchaseId,
      projectId: ctx.projectId,
      request: ctx.request,
      metadata: { reason: ctx.reason ?? null },
    });
  }

  logger.info("purchase refunded", {
    module: "billing",
    projectId: ctx.projectId,
    purchaseId,
  });

  emitWebhookEvent({
    projectId: ctx.projectId,
    environmentId: purchase.environmentId,
    eventType: "purchase.refunded",
    payload: { purchaseId, projectUserId: purchase.projectUserId, reason: ctx.reason ?? null },
  });
  return { status: "refunded" };
}

function numericGrant(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
