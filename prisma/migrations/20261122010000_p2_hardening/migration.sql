-- P2 hardening: BigInt money, Json metadata/features, consumable balances,
-- billing provider uniqueness, and reconciliation indexes.

-- Money: widen 32-bit Int to 64-bit BigInt (no data change on empty tables).
ALTER TABLE "plans" ALTER COLUMN "price" SET DATA TYPE BIGINT;
ALTER TABLE "purchases" ALTER COLUMN "amount" SET DATA TYPE BIGINT;

-- features/metadata were stored as JSON text; convert in place (data-preserving).
ALTER TABLE "plans" ALTER COLUMN "features" TYPE JSONB USING ("features"::jsonb);
ALTER TABLE "project_users" ALTER COLUMN "metadata" TYPE JSONB USING ("metadata"::jsonb);

ALTER TABLE "plans" ADD COLUMN "consumable" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "entitlement_balances" (
    "id" TEXT NOT NULL,
    "projectUserId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "entitlementId" TEXT NOT NULL,
    "balance" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "entitlement_balances_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "entitlement_balances_projectUserId_idx" ON "entitlement_balances"("projectUserId");

CREATE UNIQUE INDEX "entitlement_balances_projectUserId_planId_entitlementId_key" ON "entitlement_balances"("projectUserId", "planId", "entitlementId");

CREATE UNIQUE INDEX "billing_providers_environmentId_provider_key" ON "billing_providers"("environmentId", "provider");

CREATE INDEX "purchases_planId_idx" ON "purchases"("planId");

CREATE INDEX "purchases_subscriptionId_idx" ON "purchases"("subscriptionId");

CREATE INDEX "purchases_provider_providerTransactionId_idx" ON "purchases"("provider", "providerTransactionId");

CREATE INDEX "subscriptions_planId_idx" ON "subscriptions"("planId");

ALTER TABLE "entitlement_balances" ADD CONSTRAINT "entitlement_balances_projectUserId_fkey" FOREIGN KEY ("projectUserId") REFERENCES "project_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "entitlement_balances" ADD CONSTRAINT "entitlement_balances_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "entitlement_balances" ADD CONSTRAINT "entitlement_balances_entitlementId_fkey" FOREIGN KEY ("entitlementId") REFERENCES "entitlements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
