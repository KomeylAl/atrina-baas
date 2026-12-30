# Atrina BaaS — P3 Roadmap & Long-Term Decisions

This document records long-term (P3) decisions and the roadmap for items that
need external providers or significant architectural work.

## i18n

**Decision:** `next-intl` was removed. The dashboard is Persian-only with
hard-coded strings; there is no message catalog or locale switching.

**Roadmap:** If internationalization becomes a requirement, introduce a
message catalog (e.g. `next-intl` or a lightweight JSON dictionary) and migrate
strings incrementally. Until then, keep strings inline and avoid pulling in an
i18n framework that no code uses.

## Multi-region

Current deployment is single-region with one PostgreSQL instance and one
Next.js server. The roadmap to multi-region:

1. Extract region-specific configuration into environment variables (already
   the case for `DATABASE_URL`, `REDIS_URL`, storage credentials).
2. Choose a per-region primary database with async replication to a standby.
3. Deploy one app replica per region behind a global load balancer; route
   `/api/v1/*` data-plane traffic by project region affinity.
4. Move rate-limit and webhook/notification queues to a shared Redis (already
   supported by `rate-limit.ts`).
5. Add region to `Environment` and pin `BillingProvider`/storage to a region.

## Storage

Local filesystem storage is the only backend today; the S3-compatible backend
is deferred until an external object store is available. When enabled:

- Implement `STORAGE_BACKEND=s3` behind the existing `StorageObject` model.
- Keep the upload/download API stable (`/api/v1/storage/upload`,
  `/api/v1/storage/download/{key}`).
- Add signed-URL support for direct-to-store uploads.

## Queue / Background jobs

Webhooks use a durable outbox: each event writes a `WebhookDelivery` row and a
worker (`processPendingWebhookDeliveries`) re-attempts "pending" rows, driven
by the `/api/cron/billing-expiry` endpoint and the in-process scheduler.

Notifications and heavier jobs still run inline. Roadmap:

- Introduce a Redis-backed queue (e.g. BullMQ) for webhook delivery,
  notification send, and reconciliation, so retries survive restarts and scale
  horizontally.
- Keep the database outbox as the source of truth for at-least-once delivery;
  the queue is an optimization, not the record of record.

## Financial dashboard & reports

There is no financial dashboard yet. Roadmap:

- A billing analytics section per project: MRR/ARR, churn, refunds, and
  purchase conversion, derived from `purchases` and `subscriptions`.
- A merchant-export CSV of verified/refunded purchases for accounting.
- Per-environment revenue attribution (the `environmentId` columns already
  support this).
