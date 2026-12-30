import { describe, expect, it } from "vitest";
import { buildPurchaseIdempotencyKey } from "@/lib/billing";

const base = {
  provider: "cafebazaar",
  providerTransactionId: "purchase-token-123",
};

describe("purchase idempotency key", () => {
  it("is stable for retries of the same one-time purchase", () => {
    const first = buildPurchaseIdempotencyKey({ ...base, productType: "inapp" });
    const retry = buildPurchaseIdempotencyKey({ ...base, productType: "inapp" });
    expect(first).not.toBeNull();
    expect(retry).toBe(first);
  });

  it("is stable for retries within the same subscription period", () => {
    const anchor = new Date("2026-05-01T00:00:00Z");
    expect(
      buildPurchaseIdempotencyKey({ ...base, productType: "subscription", periodAnchor: anchor })
    ).toBe(
      buildPurchaseIdempotencyKey({ ...base, productType: "subscription", periodAnchor: anchor })
    );
  });

  it("changes when a subscription renews", () => {
    const first = buildPurchaseIdempotencyKey({
      ...base,
      productType: "subscription",
      periodAnchor: new Date("2026-06-01T00:00:00Z"),
    });
    const renewal = buildPurchaseIdempotencyKey({
      ...base,
      productType: "subscription",
      periodAnchor: new Date("2026-07-01T00:00:00Z"),
    });
    expect(renewal).not.toBe(first);
  });

  it("separates providers and products", () => {
    const cb = buildPurchaseIdempotencyKey({ ...base, productType: "inapp" });
    const mk = buildPurchaseIdempotencyKey({ ...base, provider: "myket", productType: "inapp" });
    const sub = buildPurchaseIdempotencyKey({ ...base, productType: "subscription" });
    expect(new Set([cb, mk, sub]).size).toBe(3);
  });

  it("does not leak the raw token and stays small", () => {
    const key = buildPurchaseIdempotencyKey({ ...base, productType: "inapp" })!;
    expect(key.startsWith("v1:")).toBe(true);
    expect(key.includes(base.providerTransactionId)).toBe(false);
    expect(key.length).toBeLessThan(100);
  });

  it("returns null when the store did not provide a transaction id", () => {
    expect(
      buildPurchaseIdempotencyKey({ provider: "myket", providerTransactionId: null, productType: "inapp" })
    ).toBeNull();
  });
});
