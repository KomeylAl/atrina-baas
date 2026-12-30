import { afterEach, describe, expect, it } from "vitest";
import { sealStoreConfig, openStoreConfig, summarizeStoreConfig } from "@/lib/billing/store-config";
import {
  interpretBazaarInapp,
  interpretBazaarSubscription,
  interpretMyketPurchase,
  resetStoreTokenCache,
  testStoreConnection,
  verifyCafeBazaarPurchase,
  verifyMyketPurchase,
} from "@/lib/billing/store-verify";

const bazaar = {
  mode: "live" as const,
  packageName: "ir.atrina.app",
  clientId: "client-id",
  clientSecret: "client-secret",
  refreshToken: "refresh-token-value",
};

afterEach(() => {
  resetStoreTokenCache();
  delete process.env.BILLING_CONFIG_KEY;
});

describe("store config seal", () => {
  it("round-trips live credentials and hides them in the summary", () => {
    process.env.BILLING_CONFIG_KEY = "test-billing-key-32";
    const sealed = sealStoreConfig(bazaar);
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed.includes("client-secret")).toBe(false);
    expect(openStoreConfig(sealed, "cafebazaar")).toEqual(bazaar);
    expect(summarizeStoreConfig(sealed, "cafebazaar")).toEqual({
      mode: "live",
      packageName: "ir.atrina.app",
      ready: true,
    });
  });

  it("reads the old mock payload as simulation", () => {
    const legacy = Buffer.from(JSON.stringify({ mock: true })).toString("base64");
    expect(openStoreConfig(legacy, "myket")).toEqual({ mode: "simulation" });
  });
});

describe("store purchase decisions", () => {
  it("accepts a paid Bazaar in-app purchase and rejects a refund", () => {
    expect(interpretBazaarInapp({ purchaseState: 0, purchaseTime: 1_700_000_000_000 }, "gems").status).toBe("verified");
    expect(interpretBazaarInapp({ purchaseState: 1 }, "gems").ok).toBe(false);
  });

  it("treats a Bazaar subscription as active only until validUntil", () => {
    const active = interpretBazaarSubscription({ validUntilTimestampMsec: 5_000, initiationTimestampMsec: 1_000 }, 4_000);
    expect(active.ok).toBe(true);
    expect(active.periodEnd?.getTime()).toBe(5_000);
    expect(interpretBazaarSubscription({ validUntilTimestampMsec: 3_000 }, 4_000).status).toBe("expired");
  });

  it("accepts only a successful Myket purchase", () => {
    expect(interpretMyketPurchase({ purchaseState: 0, purchaseTime: 10 }).ok).toBe(true);
    expect(interpretMyketPurchase({ purchaseState: 1 }).status).toBe("rejected");
  });

  it("calls the official Bazaar in-app URL with a refreshed access token", async () => {
    const seen: string[] = [];
    const fetchImpl: typeof fetch = async (url, init) => {
      const href = String(url);
      const rawBody = init?.body;
      const body = rawBody instanceof URLSearchParams ? rawBody.toString() : typeof rawBody === "string" ? rawBody : "";
      seen.push(`${init?.method ?? "GET"} ${href} ${body}`);
      if (href.includes("/auth/token/")) {
        return jsonResponse({ access_token: "access-1", expires_in: 3600 });
      }
      return jsonResponse({ purchaseState: 0, purchaseTime: 20, consumptionState: 1 });
    };
    const result = await verifyCafeBazaarPurchase({
      config: bazaar,
      cacheKey: "provider-1",
      storeProductId: "gems",
      purchaseToken: "token/with space",
      productType: "inapp",
      fetchImpl,
    });
    expect(result.ok).toBe(true);
    expect(result.providerTransactionId).toBe("token/with space");
    expect(seen[0]).toContain("grant_type=refresh_token");
    expect(seen[1]).toContain("/validate/ir.atrina.app/inapp/gems/purchases/token%2Fwith%20space/");
    expect(seen[1]).toContain("access_token=access-1");
  });

  it("does not grant access when Bazaar says the purchase is missing or the store errors", async () => {
    const fetchImpl: typeof fetch = async (url) => {
      if (String(url).includes("/auth/token/")) return jsonResponse({ access_token: "access-1", expires_in: 3600 });
      if (String(url).includes("/missing/")) return jsonResponse({ error: "not_found" }, 404);
      return jsonResponse({ error: "invalid_request" }, 400);
    };
    const missing = await verifyCafeBazaarPurchase({
      config: bazaar,
      cacheKey: "missing",
      storeProductId: "missing",
      purchaseToken: "nope",
      productType: "inapp",
      fetchImpl,
    });
    const broken = await verifyCafeBazaarPurchase({
      config: bazaar,
      cacheKey: "broken",
      storeProductId: "broken",
      purchaseToken: "nope",
      productType: "inapp",
      fetchImpl,
    });
    expect(missing.status).toBe("not_found");
    expect(missing.ok).toBe(false);
    expect(broken.rawPayload).toEqual({ reason: "store_unavailable", status: 400 });
    expect(broken.ok).toBe(false);
  });

  it("calls Myket verify with the developer token header", async () => {
    let header = "";
    const fetchImpl: typeof fetch = async (_url, init) => {
      header = new Headers(init?.headers).get("X-Access-Token") ?? "";
      return jsonResponse({ purchaseState: 0, purchaseTime: 30 });
    };
    const result = await verifyMyketPurchase({
      config: { mode: "live", packageName: "ir.atrina.app", accessToken: "myket-secret" },
      storeProductId: "pro",
      purchaseToken: "purchase-token",
      fetchImpl,
    });
    expect(result.ok).toBe(true);
    expect(header).toBe("myket-secret");
  });
});

describe("store connection test", () => {
  it("reports success when Bazaar issues an access token", async () => {
    const fetchImpl: typeof fetch = async () => jsonResponse({ access_token: "a", expires_in: 3600 });
    const result = await testStoreConnection("cafebazaar", bazaar, fetchImpl);
    expect(result.ok).toBe(true);
  });

  it("surfaces the store error code for wrong client credentials", async () => {
    const fetchImpl: typeof fetch = async () => jsonResponse({ error: "invalid_client" }, 401);
    const result = await testStoreConnection("cafebazaar", bazaar, fetchImpl);
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe("invalid_client");
    expect(result.message).toContain("Client ID");
  });

  it("distinguishes an expired refresh token", async () => {
    const fetchImpl: typeof fetch = async () => jsonResponse({ error: "invalid_grant" }, 400);
    const result = await testStoreConnection("cafebazaar", bazaar, fetchImpl);
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe("invalid_grant");
    expect(result.message).toContain("Refresh Token");
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
