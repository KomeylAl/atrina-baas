import { NextRequest } from "next/server";
import { expireSubscriptions, reconcileBazaarSubscriptions } from "@/lib/billing/expiry";
import { processPendingWebhookDeliveries } from "@/lib/webhooks/deliver";
import { err, ok } from "@/lib/api/response";
import { logger } from "@/lib/observability/logger";

/**
 * Scheduled subscription reconciliation.
 *
 * Wire an external cron (Vercel Cron, Kubernetes CronJob, or a plain curl
 * cron) to POST here with `Authorization: Bearer <CRON_SECRET>`. In production
 * the request is rejected unless CRON_SECRET is set and matches.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return err("NOT_CONFIGURED", "CRON_SECRET روی سرور تنظیم نشده است.", 503);
  }
  const authorization = req.headers.get("authorization");
  if (authorization !== `Bearer ${secret}`) {
    return err("UNAUTHORIZED", "توکن کرون نامعتبر است.", 401);
  }

  try {
    const result = await expireSubscriptions();
    const reconcile = await reconcileBazaarSubscriptions();
    const webhookRetries = await processPendingWebhookDeliveries();
    return ok({ ok: true, ...result, bazaar: reconcile, webhookRetries });
  } catch (error) {
    logger.error("billing expiry endpoint failed", {
      module: "billing",
      errorMessage: error instanceof Error ? error.message : "unknown",
    });
    return err("INTERNAL_ERROR", "اجرای تسویه‌ی اشتراک با خطا مواجه شد.", 500);
  }
}
