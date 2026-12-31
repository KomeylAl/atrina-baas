import { describe, it, expect } from "vitest";
import { credentialAllowsScope, isCredentialExpired } from "@/lib/auth/project/data-plane";

describe("credential scopes", () => {
  it("treats missing/empty scopes as unrestricted", () => {
    expect(credentialAllowsScope({ scopes: null }, "read")).toBe(true);
    expect(credentialAllowsScope({ scopes: "[]" }, "write")).toBe(true);
    expect(credentialAllowsScope({ scopes: "" }, "auth")).toBe(true);
  });

  it("enforces configured scopes", () => {
    expect(credentialAllowsScope({ scopes: '["read"]' }, "read")).toBe(true);
    expect(credentialAllowsScope({ scopes: '["read"]' }, "write")).toBe(false);
    expect(credentialAllowsScope({ scopes: '["*"]' }, "write")).toBe(true);
  });
});

describe("credential expiry", () => {
  it("rejects credentials whose expiresAt has passed", () => {
    const now = new Date("2026-12-30T12:00:00Z");
    expect(isCredentialExpired({ expiresAt: null }, now)).toBe(false);
    expect(isCredentialExpired({ expiresAt: new Date("2026-12-30T12:00:01Z") }, now)).toBe(false);
    expect(isCredentialExpired({ expiresAt: new Date("2026-12-30T12:00:00Z") }, now)).toBe(true);
  });
});
