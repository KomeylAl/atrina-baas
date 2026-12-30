/**
 * Next.js instrumentation — runs once per server instance on boot.
 *
 * Starts the optional in-process billing expiry scheduler for self-hosted
 * deployments. Serverless/edge deployments use the /api/cron/billing-expiry
 * endpoint instead; the scheduler is a no-op when BILLING_EXPIRY_INTERVAL_MS
 * is 0 or unset there is still the external-cron path.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startBillingExpiryScheduler } = await import("@/lib/billing/expiry");
    startBillingExpiryScheduler();
  }
}
