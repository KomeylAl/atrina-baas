import { db } from "@/lib/db";
import { logger } from "@/lib/observability/logger";
import { openStoreConfig, type BazaarLiveConfig } from "@/lib/billing/store-config";
import { verifyCafeBazaarPurchase } from "@/lib/billing/store-verify";
import { emitWebhookEvent, processPendingWebhookDeliveries } from "@/lib/webhooks/deliver";

export type ExpiryResult = {
  expired: number;
  canceled: number;
};

/**
 * Sweep subscriptions whose paid period has ended.
 *
 * - A still-running period is left untouched.
 * - A period that ended is marked `expired`, or `canceled` when the user had
 *   already asked to cancel at period end.
 *
 * Idempotent: once a subscription is no longer `active` it is not selected
 * again, so the sweep can run concurrently or on multiple instances.
 */
export async function expireSubscriptions(now: Date = new Date()): Promise<ExpiryResult> {
  const due = await db.subscription.findMany({
    where: { status: "active", currentPeriodEnd: { lt: now } },
    select: { id: true, cancelAtPeriodEnd: true, projectId: true, environmentId: true, projectUserId: true },
  });
  if (due.length === 0) return { expired: 0, canceled: 0 };

  const canceled = due.filter((s) => s.cancelAtPeriodEnd);
  const expired = due.filter((s) => !s.cancelAtPeriodEnd);
  const canceledIds = canceled.map((s) => s.id);
  const expiredIds = expired.map((s) => s.id);

  await db.$transaction(async (tx) => {
    if (expiredIds.length > 0) {
      await tx.subscription.updateMany({
        where: { id: { in: expiredIds } },
        data: { status: "expired" },
      });
      await tx.subscriptionEvent.createMany({
        data: expiredIds.map((id) => ({
          subscriptionId: id,
          eventType: "subscription.expired",
          source: "system",
          occurredAt: now,
          processedAt: now,
          payloadRedacted: JSON.stringify({ reason: "period_ended" }),
        })),
      });
    }
    if (canceledIds.length > 0) {
      await tx.subscription.updateMany({
        where: { id: { in: canceledIds } },
        data: { status: "canceled" },
      });
      await tx.subscriptionEvent.createMany({
        data: canceledIds.map((id) => ({
          subscriptionId: id,
          eventType: "subscription.canceled",
          source: "system",
          occurredAt: now,
          processedAt: now,
          payloadRedacted: JSON.stringify({ reason: "cancel_at_period_end" }),
        })),
      });
    }
  });

  for (const s of expired) {
    emitWebhookEvent({
      projectId: s.projectId,
      environmentId: s.environmentId,
      eventType: "subscription.expired",
      payload: { subscriptionId: s.id, projectUserId: s.projectUserId },
    });
  }
  for (const s of canceled) {
    emitWebhookEvent({
      projectId: s.projectId,
      environmentId: s.environmentId,
      eventType: "subscription.canceled",
      payload: { subscriptionId: s.id, projectUserId: s.projectUserId },
    });
  }

  if (expiredIds.length > 0 || canceledIds.length > 0) {
    logger.info("billing expiry sweep", {
      module: "billing",
      expired: expiredIds.length,
      canceled: canceledIds.length,
    });
  }
  return { expired: expiredIds.length, canceled: canceledIds.length };
}

const DEFAULT_INTERVAL_MS = 15 * 60 * 1000;

export type BazaarReconcileResult = {
  checked: number;
  extended: number;
  expired: number;
  skipped: number;
};

/**
 * Reconcile active Cafe Bazaar subscriptions against the store.
 *
 * Cafe Bazaar does not deliver webhooks, so a renewal that happened in the
 * store console only becomes visible by polling the subscription endpoint. For
 * every active Bazaar subscription we re-read `validUntilTimestampMsec`:
 * - a newer validity extends `currentPeriodEnd` (never shortens it),
 * - an expired validity marks the subscription `expired`.
 *
 * Subscriptions without a live provider config are skipped.
 */
export async function reconcileBazaarSubscriptions(
  now: Date = new Date()
): Promise<BazaarReconcileResult> {
  const subs = await db.subscription.findMany({
    where: { provider: "cafebazaar", status: { in: ["active", "canceled"] } },
    include: { purchases: { orderBy: { createdAt: "desc" }, take: 1 } },
    take: 500,
  });

  let checked = 0;
  let extended = 0;
  let expired = 0;
  let skipped = 0;

  for (const sub of subs) {
    const lastPurchase = sub.purchases[0];
    const token = sub.providerSubscriptionId ?? lastPurchase?.providerPurchaseToken ?? null;
    const sku = lastPurchase?.providerProductId ?? null;
    if (!token || !sku) {
      skipped++;
      continue;
    }

    let provider;
    try {
      provider = await db.billingProvider.findUnique({
        where: { environmentId_provider: { environmentId: sub.environmentId, provider: "cafebazaar" } },
      });
    } catch {
      skipped++;
      continue;
    }
    if (!provider) {
      skipped++;
      continue;
    }

    try {
      const config = openStoreConfig(provider.configurationEnc, "cafebazaar");
      if (config.mode !== "live") {
        skipped++;
        continue;
      }
      const result = await verifyCafeBazaarPurchase({
        config: config as BazaarLiveConfig,
        cacheKey: provider.id,
        storeProductId: sku,
        purchaseToken: token,
        productType: "subscription",
      });
      checked++;
      if (!result.ok) {
        if (result.status === "expired") {
          await db.subscription.update({ where: { id: sub.id }, data: { status: "expired" } });
          await db.subscriptionEvent.create({
            data: {
              subscriptionId: sub.id,
              eventType: "subscription.expired",
              source: "cafebazaar",
              occurredAt: now,
              processedAt: now,
              payloadRedacted: JSON.stringify({ reason: "store_expired" }),
            },
          });
          expired++;
        }
        continue;
      }
      const storeEnd = result.periodEnd ?? null;
      if (storeEnd && (!sub.currentPeriodEnd || storeEnd.getTime() > sub.currentPeriodEnd.getTime())) {
        await db.subscription.update({
          where: { id: sub.id },
          data: {
            currentPeriodEnd: storeEnd,
            // If the store still reports a future validity, the user is still
            // paid up: reactivate a subscription that was canceled locally.
            status: "active",
            cancelAtPeriodEnd: false,
          },
        });
        await db.subscriptionEvent.create({
          data: {
            subscriptionId: sub.id,
            eventType: "subscription.renewed",
            source: "cafebazaar",
            occurredAt: now,
            processedAt: now,
            payloadRedacted: JSON.stringify({ reason: "store_reconcile", periodEnd: storeEnd.toISOString() }),
          },
        });
        extended++;
      }
    } catch (error) {
      logger.warn("bazaar subscription reconcile failed", {
        module: "billing",
        subscriptionId: sub.id,
        errorMessage: error instanceof Error ? error.name : "unknown",
      });
      skipped++;
    }
  }

  if (checked > 0) {
    logger.info("bazaar subscription reconcile", {
      module: "billing",
      checked,
      extended,
      expired,
      skipped,
    });
  }
  return { checked, extended, expired, skipped };
}

/**
 * Optional in-process scheduler for self-hosted deployments.
 *
 * Disabled by default. Set `BILLING_EXPIRY_INTERVAL_MS` to a positive number to
 * run the sweep on a timer; set `BILLING_EXPIRY_INTERVAL_MS=0` to disable it
 * explicitly (e.g. when an external cron hits the /api/cron endpoint instead).
 */
export function startBillingExpiryScheduler(): () => void {
  const raw = process.env.BILLING_EXPIRY_INTERVAL_MS;
  const interval = raw === undefined ? DEFAULT_INTERVAL_MS : Number(raw);
  if (!Number.isFinite(interval) || interval <= 0) return () => {};

  const run = async () => {
    try {
      await expireSubscriptions();
      await reconcileBazaarSubscriptions();
    } catch (error) {
      logger.error("billing sweep failed", {
        module: "billing",
        errorMessage: error instanceof Error ? error.message : "unknown",
      });
    }
    try {
      await processPendingWebhookDeliveries();
    } catch (error) {
      logger.error("webhook outbox sweep failed", {
        module: "webhooks",
        errorMessage: error instanceof Error ? error.message : "unknown",
      });
    }
  };

  // Do not delay the first sweep for a full interval.
  void run();
  const timer = setInterval(() => void run(), interval);
  timer.unref?.();
  return () => clearInterval(timer);
}
