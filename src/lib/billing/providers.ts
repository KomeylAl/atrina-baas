/**
 * Billing provider metadata and verification result types.
 *
 * Live Cafe Bazaar and Myket purchases are verified in store-verify.ts; there
 * are no in-process mock adapters anymore.
 */

export type VerifyPurchaseResult = {
  ok: boolean;
  status: "verified" | "rejected" | "expired" | "not_found";
  amount?: number;
  currency?: string;
  providerTransactionId?: string;
  purchasedAt?: Date;
  /** In mock mode, we accept any token starting with "demo_v_" or "demo_s_". */
  rawPayload?: Record<string, unknown>;
};

/**
 * Capability matrix — documented for the README requirement (section 8.5).
 * In a real implementation, this should be checked against the official
 * provider documentation and the date recorded.
 */
export const CAPABILITY_MATRIX = {
  cafebazaar: {
    recurring: true,
    billingPeriods: ["monthly", "yearly"],
    webhooks: false,
    serverVerification: true,
    sourceUrl: "https://developers.cafebazaar.ir/en/guidelines/in-app-billing/api/validation",
    lastChecked: "2026-10-31",
    notes: "Live: GET pardakht.cafebazaar.ir/devapi/v2 validate inapp and applications/subscriptions. Access token from refresh_token. Webhooks are not provided by Bazaar.",
  },
  myket: {
    recurring: true,
    billingPeriods: ["monthly", "yearly"],
    webhooks: false,
    serverVerification: true,
    sourceUrl: "https://myket.ir/kb/pages/server-to-server-payment-validation-api/",
    lastChecked: "2026-10-31",
    notes: "Live: POST developer.myket.ir/.../purchases/products/{sku}/verify with X-Access-Token and tokenId. Demo tokens remain only in development and staging.",
  },
} as const;

export function listBillingProviders(): Array<{ name: string; supportsRecurring: boolean }> {
  return Object.entries(CAPABILITY_MATRIX).map(([name, c]) => ({
    name,
    supportsRecurring: c.recurring,
  }));
}
