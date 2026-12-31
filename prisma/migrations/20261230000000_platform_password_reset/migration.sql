-- Dashboard (platform user) password reset tokens.
CREATE TABLE "platform_password_resets" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_password_resets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "platform_password_resets_tokenHash_key" ON "platform_password_resets"("tokenHash");

CREATE INDEX "platform_password_resets_userId_usedAt_idx" ON "platform_password_resets"("userId", "usedAt");

ALTER TABLE "platform_password_resets" ADD CONSTRAINT "platform_password_resets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "platform_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
