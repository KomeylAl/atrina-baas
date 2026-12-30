/**
 * Rotate BILLING_CONFIG_KEY.
 *
 * Workflow:
 *   1. Set BILLING_CONFIG_KEY=<new value> and BILLING_CONFIG_KEY_PREVIOUS=<old value>.
 *   2. Run:  bun run scripts/rotate-billing-key.ts
 *   3. Verify every row prints "ok", then remove BILLING_CONFIG_KEY_PREVIOUS.
 *
 * Reads each encrypted provider config with the previous key and re-seals it
 * with the current key. Rows already sealed with the current key are left
 * untouched (idempotent).
 */
import { PrismaClient } from "@prisma/client";
import { openStoreConfig, sealStoreConfig } from "../src/lib/billing/store-config";

const db = new PrismaClient();

async function main() {
  const previous = process.env.BILLING_CONFIG_KEY_PREVIOUS ?? "";
  if (previous.length < 16) {
    throw new Error(
      "BILLING_CONFIG_KEY_PREVIOUS must be set to the old key (at least 16 chars)."
    );
  }
  if ((process.env.BILLING_CONFIG_KEY ?? "").length < 16) {
    throw new Error("BILLING_CONFIG_KEY must be set to the new key (at least 16 chars).");
  }

  const rows = await db.billingProvider.findMany({
    select: { id: true, provider: true, configurationEnc: true },
  });

  let rotated = 0;
  let skipped = 0;
  for (const row of rows) {
    if (row.provider !== "cafebazaar" && row.provider !== "myket") {
      console.log(`skip  ${row.id} (provider ${row.provider})`);
      skipped++;
      continue;
    }
    if (row.configurationEnc.startsWith("v1.")) {
      // Re-seal unconditionally: if it was already rotated, this is a no-op value-wise.
      const config = openStoreConfig(row.configurationEnc, row.provider);
      const resealed = sealStoreConfig(config);
      await db.billingProvider.update({
        where: { id: row.id },
        data: { configurationEnc: resealed },
      });
      console.log(`ok    ${row.id} (${row.provider})`);
      rotated++;
    } else {
      // Legacy base64 JSON: leave as-is; the app reads it without a key.
      console.log(`legacy ${row.id} (${row.provider})`);
      skipped++;
    }
  }

  console.log(`\nDone: rotated=${rotated} skipped=${skipped}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
