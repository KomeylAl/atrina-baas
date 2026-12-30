import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  openStoreConfig,
  sealStoreConfig,
  type StoreConfig,
} from "@/lib/billing/store-config";

const NEW_KEY = "new-billing-key-16+";
const OLD_KEY = "old-billing-key-16+";

const config: StoreConfig = {
  mode: "live",
  packageName: "ir.example.app",
  accessToken: "myket-access-token",
};

describe("store config key rotation", () => {
  beforeEach(() => {
    process.env.BILLING_CONFIG_KEY = NEW_KEY;
    delete process.env.BILLING_CONFIG_KEY_PREVIOUS;
  });
  afterEach(() => {
    delete process.env.BILLING_CONFIG_KEY;
    delete process.env.BILLING_CONFIG_KEY_PREVIOUS;
  });

  it("seals and opens with the primary key", () => {
    const sealed = sealStoreConfig(config);
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(openStoreConfig(sealed, "myket")).toEqual(config);
  });

  it("opens a value sealed with the previous key during rotation", () => {
    // Seal with the old key.
    process.env.BILLING_CONFIG_KEY = OLD_KEY;
    const sealedWithOld = sealStoreConfig(config);

    // Rotate: new key becomes primary, old becomes previous.
    process.env.BILLING_CONFIG_KEY = NEW_KEY;
    process.env.BILLING_CONFIG_KEY_PREVIOUS = OLD_KEY;

    expect(openStoreConfig(sealedWithOld, "myket")).toEqual(config);
  });

  it("does not leak the plaintext into the sealed value", () => {
    const sealed = sealStoreConfig(config);
    expect(sealed.includes("myket-access-token")).toBe(false);
    expect(sealed.includes("ir.example.app")).toBe(false);
  });
});
