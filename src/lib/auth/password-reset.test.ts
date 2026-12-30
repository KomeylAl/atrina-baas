import { describe, expect, it } from "vitest";
import {
  createPasswordResetToken,
  isPasswordResetUsable,
  PASSWORD_RESET_TTL_MS,
} from "@/lib/auth/password-reset";
import { hashSecret } from "@/lib/security/crypto";

describe("password reset tokens", () => {
  it("stores a hash, never the raw token", () => {
    const reset = createPasswordResetToken(new Date("2026-05-01T00:00:00Z"));
    expect(reset.token.length).toBeGreaterThan(20);
    expect(reset.tokenHash).toBe(hashSecret(reset.token));
    expect(reset.tokenHash).not.toBe(reset.token);
    expect(reset.expiresAt.getTime()).toBe(
      new Date("2026-05-01T00:00:00Z").getTime() + PASSWORD_RESET_TTL_MS
    );
  });

  it("issues a different token on every request", () => {
    const a = createPasswordResetToken();
    const b = createPasswordResetToken();
    expect(a.token).not.toBe(b.token);
    expect(a.tokenHash).not.toBe(b.tokenHash);
  });

  it("rejects expired and already-used tokens", () => {
    const now = new Date("2026-05-01T00:00:00Z");
    expect(isPasswordResetUsable({ expiresAt: new Date("2026-05-01T00:10:00Z") }, now)).toBe(true);
    expect(isPasswordResetUsable({ expiresAt: new Date("2026-04-30T23:59:00Z") }, now)).toBe(false);
    expect(
      isPasswordResetUsable(
        { expiresAt: new Date("2026-05-01T00:10:00Z"), usedAt: new Date("2026-05-01T00:00:00Z") },
        now
      )
    ).toBe(false);
  });
});
