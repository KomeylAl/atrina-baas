import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "crypto";
import { z } from "zod";

const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;

const packageName = z.string().min(3).max(200).regex(PACKAGE_NAME, "نام بسته باید مثل ir.example.app باشد");

export const simulationConfigSchema = z.object({
  mode: z.literal("simulation"),
});

export const bazaarLiveConfigSchema = z.object({
  mode: z.literal("live"),
  packageName,
  clientId: z.string().min(4).max(200),
  clientSecret: z.string().min(4).max(200),
  refreshToken: z.string().min(8).max(500),
});

export const myketLiveConfigSchema = z.object({
  mode: z.literal("live"),
  packageName,
  accessToken: z.string().min(8).max(500),
});

export type SimulationConfig = z.infer<typeof simulationConfigSchema>;
export type BazaarLiveConfig = z.infer<typeof bazaarLiveConfigSchema>;
export type MyketLiveConfig = z.infer<typeof myketLiveConfigSchema>;
export type StoreConfig = SimulationConfig | BazaarLiveConfig | MyketLiveConfig;

export class BillingConfigKeyError extends Error {
  constructor() {
    super("BILLING_CONFIG_KEY");
    this.name = "BillingConfigKeyError";
  }
}

function deriveKey(secret: string): Buffer {
  return scryptSync(secret, "atrina-billing-v1", 32);
}

function primaryKey(): Buffer {
  const secret = process.env.BILLING_CONFIG_KEY ?? "";
  if (secret.length < 16) throw new BillingConfigKeyError();
  return deriveKey(secret);
}

/** The previous key during a rotation window. Returns null when not set. */
function previousKey(): Buffer | null {
  const secret = process.env.BILLING_CONFIG_KEY_PREVIOUS ?? "";
  if (secret.length < 16) return null;
  return deriveKey(secret);
}

export function sealStoreConfig(value: StoreConfig): string {
  const key = primaryKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function openStoreConfig(stored: string, provider: "cafebazaar" | "myket"): StoreConfig {
  const parsed = stored.startsWith("v1.")
    ? decryptWithFallback(stored)
    : legacyJson(stored);
  return normalizeStoreConfig(parsed, provider);
}

export function summarizeStoreConfig(stored: string, provider: "cafebazaar" | "myket"): {
  mode: "live" | "simulation";
  packageName: string | null;
  ready: boolean;
} {
  try {
    const config = openStoreConfig(stored, provider);
    if (config.mode !== "live") return { mode: "simulation", packageName: null, ready: false };
    return { mode: "live", packageName: config.packageName, ready: true };
  } catch {
    if (stored.startsWith("v1.")) return { mode: "live", packageName: null, ready: false };
    return { mode: "simulation", packageName: null, ready: false };
  }
}

export function parseStoreConfigInput(provider: "cafebazaar" | "myket", input: unknown): StoreConfig {
  if (provider === "cafebazaar") {
    const parsed = z.union([simulationConfigSchema, bazaarLiveConfigSchema]).parse(input);
    return parsed;
  }
  return z.union([simulationConfigSchema, myketLiveConfigSchema]).parse(input);
}

function decryptWithFallback(stored: string): unknown {
  try {
    return decrypt(stored, primaryKey());
  } catch (error) {
    const prev = previousKey();
    if (prev) {
      return decrypt(stored, prev);
    }
    throw error;
  }
}

function decrypt(stored: string, key: Buffer): unknown {
  const [, ivPart, tagPart, dataPart] = stored.split(".");
  if (!ivPart || !tagPart || !dataPart) throw new Error("bad seal");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataPart, "base64url")),
    decipher.final(),
  ]);
  return JSON.parse(plain.toString("utf8")) as unknown;
}

function legacyJson(stored: string): unknown {
  try {
    return JSON.parse(Buffer.from(stored, "base64").toString("utf8"));
  } catch {
    return { mode: "simulation" };
  }
}

function normalizeStoreConfig(value: unknown, provider: "cafebazaar" | "myket"): StoreConfig {
  if (!value || typeof value !== "object") return { mode: "simulation" };
  const record = value as Record<string, unknown>;
  if (record.mode !== "live" && record.mock === true) return { mode: "simulation" };
  if (record.mode !== "live") return { mode: "simulation" };
  if (provider === "cafebazaar") return bazaarLiveConfigSchema.parse(record);
  return myketLiveConfigSchema.parse(record);
}
