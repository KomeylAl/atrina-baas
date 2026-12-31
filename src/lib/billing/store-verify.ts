import type { BazaarLiveConfig, MyketLiveConfig } from "@/lib/billing/store-config";
import type { VerifyPurchaseResult } from "@/lib/billing/providers";

const BAZAAR_TOKEN_URL = "https://pardakht.cafebazaar.ir/devapi/v2/auth/token/";
const BAZAAR_API = "https://pardakht.cafebazaar.ir/devapi/v2/api";
const MYKET_API = "https://developer.myket.ir/api/partners/applications";

export type StoreProductType = "inapp" | "subscription";

type TokenCache = Map<string, { token: string; expiresAt: number }>;
const tokenCache: TokenCache = new Map();

export function resetStoreTokenCache(): void {
  tokenCache.clear();
}

export function isDemoPurchaseToken(token: string): boolean {
  return token.startsWith("demo_v_") || token.startsWith("demo_s_");
}

export function verifyDemoPurchase(provider: "cafebazaar" | "myket", purchaseToken: string, storeProductId: string): VerifyPurchaseResult {
  if (!isDemoPurchaseToken(purchaseToken)) return { ok: false, status: "rejected" };
  const prefix = provider === "cafebazaar" ? "cb" : "mk";
  return {
    ok: true,
    status: "verified",
    providerTransactionId: `${prefix}_tx_${purchaseToken.slice(6)}`,
    purchasedAt: new Date(),
    rawPayload: { store: provider, storeProductId, simulated: true },
  };
}

export function interpretBazaarInapp(body: Record<string, unknown>, storeProductId: string): VerifyPurchaseResult {
  if (body.purchaseState !== 0) {
    return { ok: false, status: "rejected", rawPayload: redactStoreBody(body) };
  }
  const purchasedAt = typeof body.purchaseTime === "number" ? new Date(body.purchaseTime) : new Date();
  return {
    ok: true,
    status: "verified",
    purchasedAt,
    rawPayload: redactStoreBody(body),
    providerTransactionId: storeProductId,
  };
}

export function interpretBazaarSubscription(body: Record<string, unknown>, nowMs: number): VerifyPurchaseResult & { periodEnd?: Date } {
  const until = body.validUntilTimestampMsec;
  if (typeof until !== "number") return { ok: false, status: "rejected", rawPayload: redactStoreBody(body) };
  const periodEnd = new Date(until);
  const purchasedAt = typeof body.initiationTimestampMsec === "number" ? new Date(body.initiationTimestampMsec) : new Date();
  if (until <= nowMs) {
    return { ok: false, status: "expired", purchasedAt, periodEnd, rawPayload: redactStoreBody(body) };
  }
  return { ok: true, status: "verified", purchasedAt, periodEnd, rawPayload: redactStoreBody(body) };
}

export function interpretMyketPurchase(body: Record<string, unknown>): VerifyPurchaseResult {
  if (body.purchaseState !== 0) return { ok: false, status: "rejected", rawPayload: redactStoreBody(body) };
  // Never fabricate purchaseTime: subscription idempotency relies on it being
  // stable across retries of the same token.
  const purchasedAt =
    typeof body.purchaseTime === "number" && Number.isFinite(body.purchaseTime)
      ? new Date(body.purchaseTime)
      : undefined;
  return {
    ok: true,
    status: "verified",
    ...(purchasedAt ? { purchasedAt } : {}),
    rawPayload: redactStoreBody(body),
  };
}

export async function verifyCafeBazaarPurchase(input: {
  config: BazaarLiveConfig;
  cacheKey: string;
  storeProductId: string;
  purchaseToken: string;
  productType: StoreProductType;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}): Promise<VerifyPurchaseResult & { periodEnd?: Date }> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const nowMs = input.nowMs ?? Date.now();
  const path = input.productType === "subscription"
    ? ["applications", input.config.packageName, "subscriptions", input.storeProductId, "purchases", input.purchaseToken]
    : ["validate", input.config.packageName, "inapp", input.storeProductId, "purchases", input.purchaseToken];
  let accessToken = await bazaarAccessToken(input.config, input.cacheKey, fetchImpl);
  let response = await storeFetch(fetchImpl, bazaarUrl(path, accessToken), { method: "GET" });
  if (response.status === 401) {
    tokenCache.delete(input.cacheKey);
    accessToken = await bazaarAccessToken(input.config, input.cacheKey, fetchImpl);
    response = await storeFetch(fetchImpl, bazaarUrl(path, accessToken), { method: "GET" });
  }
  const body = await readJson(response);
  if (!response.ok) return bazaarFailure(response.status, body);
  const result = input.productType === "subscription"
    ? interpretBazaarSubscription(body, nowMs)
    : interpretBazaarInapp(body, input.storeProductId);
  return { ...result, providerTransactionId: input.purchaseToken };
}

export async function verifyMyketPurchase(input: {
  config: MyketLiveConfig;
  storeProductId: string;
  purchaseToken: string;
  fetchImpl?: typeof fetch;
}): Promise<VerifyPurchaseResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const url = new URL(`${MYKET_API}/${encodePath(input.config.packageName)}/purchases/products/${encodePath(input.storeProductId)}/verify`);
  const response = await storeFetch(fetchImpl, url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Access-Token": input.config.accessToken,
    },
    body: JSON.stringify({ tokenId: input.purchaseToken }),
  });
  const body = await readJson(response);
  if (response.status === 404) return { ok: false, status: "not_found", rawPayload: redactStoreBody(body) };
  if (!response.ok) return { ok: false, status: "rejected", rawPayload: { reason: "store_unavailable", status: response.status } };
  return { ...interpretMyketPurchase(body), providerTransactionId: input.purchaseToken };
}

type BazaarTokenResult =
  | { ok: true; accessToken: string; expiresIn: number }
  | { ok: false; errorCode: string; status: number };

/**
 * Exchange the Bazaar refresh token for an access token.
 * Returns the store error code instead of throwing so callers can explain it.
 */
async function bazaarTokenRequest(
  config: BazaarLiveConfig,
  fetchImpl: typeof fetch
): Promise<BazaarTokenResult> {
  let response: Response;
  try {
    response = await storeFetch(fetchImpl, BAZAAR_TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: config.refreshToken,
      }),
    });
  } catch (error) {
    return { ok: false, errorCode: (error as Error).name === "AbortError" ? "timeout" : "network", status: 0 };
  }

  const body = await readJson(response);
  if (!response.ok || typeof body.access_token !== "string") {
    const errorCode = typeof body.error === "string" ? body.error : `http_${response.status}`;
    return { ok: false, errorCode, status: response.status };
  }
  return {
    ok: true,
    accessToken: body.access_token,
    expiresIn: typeof body.expires_in === "number" ? body.expires_in : 3600,
  };
}

async function bazaarAccessToken(config: BazaarLiveConfig, cacheKey: string, fetchImpl: typeof fetch): Promise<string> {
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.token;
  const result = await bazaarTokenRequest(config, fetchImpl);
  if (!result.ok) throw new Error(`bazaar_token:${result.errorCode}`);
  tokenCache.set(cacheKey, { token: result.accessToken, expiresAt: Date.now() + result.expiresIn * 1000 });
  return result.accessToken;
}

function bazaarUrl(parts: string[], accessToken: string): URL {
  const url = new URL(`${BAZAAR_API}/${parts.map(encodePath).join("/")}/`);
  url.searchParams.set("access_token", accessToken);
  return url;
}

function encodePath(value: string): string {
  return encodeURIComponent(value);
}

function bazaarFailure(status: number, body: Record<string, unknown>): VerifyPurchaseResult {
  if (body.error === "not_found" || status === 404) {
    return { ok: false, status: "not_found", rawPayload: redactStoreBody(body) };
  }
  return { ok: false, status: "rejected", rawPayload: { reason: "store_unavailable", status } };
}

export type StoreConnectionTest = {
  ok: boolean;
  message: string;
  /** Store error code (e.g. invalid_client, invalid_grant) when available. */
  errorCode?: string;
};

function bazaarErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case "invalid_client":
      return "بازار Client ID یا Client Secret را نپذیرفت. این کلیدها باید از بخش «پرداخت درون‌برنامه‌ای» همان برنامه باشند، نه «ورود با بازار» یا «API توسعه‌دهندگان».";
    case "invalid_grant":
      return "Refresh Token نامعتبر یا منقضی است. از همان بخش «پرداخت درون‌برنامه‌ای» یک Refresh Token تازه بسازید/بازنشانی کنید.";
    case "invalid_request":
      return "درخواست توکن ناقص است؛ مقادیر خالی یا کاراکتر اضافه در Client/Refresh Token را بررسی کنید.";
    case "unauthorized":
    case "http_401":
      return "بازار دسترسی را رد کرد (401). معمولاً Client/Refresh Token اشتباه یا باطل شده است.";
    case "timeout":
      return "ارتباط با بازار timeout شد. اتصال شبکه/فایروال سرور را بررسی کنید.";
    case "network":
      return "ارتباط با بازار برقرار نشد (خطای شبکه). اتصال خروجی سرور را بررسی کنید.";
    default:
      return `بازار اعتبارنامه را نپذیرفت (کد خطا: ${errorCode}). کلیدها را بررسی کنید.`;
  }
}

/**
 * Validate store credentials without a purchase.
 *
 * Cafe Bazaar exchanges the refresh token for an access token (a real
 * credential check). Myket has no auth-only endpoint, so we only confirm the
 * configuration is well-formed; the credential is exercised on first purchase.
 */
export async function testStoreConnection(
  provider: "cafebazaar" | "myket",
  config: BazaarLiveConfig | MyketLiveConfig,
  fetchImpl: typeof fetch = fetch
): Promise<StoreConnectionTest> {
  if (provider === "cafebazaar") {
    const result = await bazaarTokenRequest(config as BazaarLiveConfig, fetchImpl);
    if (result.ok) {
      return { ok: true, message: "اتصال به کافه‌بازار برقرار است و اعتبارنامه معتبر است." };
    }
    return {
      ok: false,
      message: bazaarErrorMessage(result.errorCode),
      errorCode: result.errorCode,
    };
  }
  return {
    ok: true,
    message: "پیکربندی مایکت معتبر است (مایکت endpoint تست مجزا ندارد؛ در اولین خرید اعتبارسنجی می‌شود).",
  };
}

async function storeFetch(fetchImpl: typeof fetch, url: string | URL, init: RequestInit): Promise<Response> {
  return fetchImpl(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(8000) });
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const value = await response.json() as unknown;
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    return {};
  }
  return {};
}

function redactStoreBody(body: Record<string, unknown>): Record<string, unknown> {
  const hidden = ["access_token", "refresh_token", "client_secret", "token", "tokenid"];
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (hidden.includes(key.toLowerCase())) continue;
    result[key] = value;
  }
  return result;
}
