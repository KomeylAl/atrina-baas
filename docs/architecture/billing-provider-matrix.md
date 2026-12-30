# Atrina BaaS — Billing Provider Capability Matrix

**Last verified:** 2026-10-31
**Status:** Live server verification for Cafe Bazaar and Myket. Demo tokens remain only in development and staging.

Credentials are stored per environment in `BillingProvider.configurationEnc`, sealed with `BILLING_CONFIG_KEY`. The app sends `purchaseToken`, `storeProductId`, and `provider` to `POST /api/v1/billing/purchases/verify`. The plan and the purchase type are resolved on the server from the `ProviderProduct` mapping; the client cannot choose them.

---

## CafeBazaar

| Capability | Status | Notes |
|---|---|---|
| Recurring subscriptions | Supported | Separate subscription validation URL |
| Server-side purchase verification | Implemented | `GET /devapi/v2/api/validate/{package}/inapp/{sku}/purchases/{token}/` |
| Server-side subscription status | Implemented | `GET /devapi/v2/api/applications/{package}/subscriptions/{sku}/purchases/{token}/` |
| Access token | Implemented | Refresh token exchanged at `/devapi/v2/auth/token/` |
| Outbound webhooks | Not provided | Do not invent a webhook receiver |

A purchase is valid when `purchaseState` is `0`. A subscription is active only while `validUntilTimestampMsec` is in the future; that timestamp becomes `currentPeriodEnd`. `not_found` is the only response that means the purchase does not exist. Other client errors do not grant access.

**Source:** https://developers.cafebazaar.ir/en/guidelines/in-app-billing/api/validation

## Myket

| Capability | Status | Notes |
|---|---|---|
| Server-side purchase verification | Implemented | `POST /api/partners/applications/{package}/purchases/products/{sku}/verify` |
| Access token | Header `X-Access-Token` | Server-side only |
| Outbound webhooks | Not implemented | The documented path is the verify call above |

Request body is `{ "tokenId": "..." }`. `purchaseState` `0` is success. The same endpoint is used for one-time products and subscriptions.

**Source:** https://myket.ir/kb/pages/server-to-server-payment-validation-api/

## Rules

1. A token starting with `demo_v_` or `demo_s_` is accepted only when the environment is development or staging.
2. A real token in any environment calls the store configured for that environment. Missing credentials return `STORE_NOT_CONFIGURED`.
3. The `storeProductId` must be mapped to a plan in the same environment (`ProviderProduct`). Unmapped SKUs return `PRODUCT_NOT_MAPPED`. The mapping is authoritative: a client-sent `planId` is optional and is rejected with `PLAN_MISMATCH` if it disagrees with the mapping.
4. The purchase type comes from `Plan.billingType` (`subscription` or `one_time`), never from the client. A `one_time` plan never creates or extends a subscription.
5. Idempotency is keyed by the purchase token and, for subscriptions, by the store's stable period anchor (`validUntil` or purchase time). Retrying the same store purchase returns `alreadyProcessed` instead of granting a second period.
6. A purchase token already bound to another project user is rejected with `PURCHASE_ALREADY_CLAIMED`; replaying it for a second account never grants access.
7. Renewals extend the running `currentPeriodEnd` rather than starting from "now", so renewing early never loses days and replaying an old token never creates a free period.
8. For a Bazaar subscription, the store's `validUntilTimestampMsec` is authoritative but can only extend the granted period, never shorten it.
9. Calendar periods are computed in UTC with month-end clamping: a plan bought on Jan 31 renews on Feb 28/29, not Mar 3.
10. Verification is rate limited per credential and user (20 requests per minute) before the store is called.
