-- P0 billing hardening: server-side SKU mapping, replay protection, reset tokens.

-- The old single-column index is replaced by (projectUserId, createdAt).
DROP INDEX "purchases_projectUserId_idx";

ALTER TABLE "plans" ADD COLUMN     "billingType" TEXT NOT NULL DEFAULT 'subscription';

ALTER TABLE "purchases" ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "subscriptionId" TEXT;

CREATE TABLE "project_password_resets" (
    "id" TEXT NOT NULL,
    "projectUserId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_password_resets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "project_password_resets_tokenHash_key" ON "project_password_resets"("tokenHash");

CREATE INDEX "project_password_resets_projectUserId_usedAt_idx" ON "project_password_resets"("projectUserId", "usedAt");

CREATE INDEX "provider_products_planId_idx" ON "provider_products"("planId");

CREATE UNIQUE INDEX "provider_products_environmentId_provider_storeProductId_key" ON "provider_products"("environmentId", "provider", "storeProductId");

CREATE UNIQUE INDEX "provider_products_planId_provider_environmentId_key" ON "provider_products"("planId", "provider", "environmentId");

CREATE INDEX "purchases_projectUserId_createdAt_idx" ON "purchases"("projectUserId", "createdAt");

CREATE UNIQUE INDEX "purchases_provider_idempotencyKey_key" ON "purchases"("provider", "idempotencyKey");

CREATE INDEX "subscriptions_status_currentPeriodEnd_idx" ON "subscriptions"("status", "currentPeriodEnd");

ALTER TABLE "project_password_resets" ADD CONSTRAINT "project_password_resets_projectUserId_fkey" FOREIGN KEY ("projectUserId") REFERENCES "project_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "purchases" ADD CONSTRAINT "purchases_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
