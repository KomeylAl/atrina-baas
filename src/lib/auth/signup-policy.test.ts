import { describe, it, expect } from "vitest";
import { isSignupAllowed } from "@/lib/auth/signup-policy";

describe("isSignupAllowed", () => {
  it("allows the first account for bootstrap", () => {
    expect(isSignupAllowed({ email: "a@b.com", existingUserCount: 0, env: {} })).toBe(true);
  });

  it("blocks public signup by default once an account exists", () => {
    expect(isSignupAllowed({ email: "a@b.com", existingUserCount: 1, env: {} })).toBe(false);
  });

  it("allows public signup when explicitly enabled", () => {
    expect(
      isSignupAllowed({ email: "a@b.com", existingUserCount: 3, env: { ALLOW_PUBLIC_SIGNUP: "true" } })
    ).toBe(true);
  });

  it("supports exact email and domain allowlists", () => {
    const env = { SIGNUP_ALLOWED_EMAILS: "ali@atrinadev.com, @example.org" };
    expect(isSignupAllowed({ email: "ALI@atrinadev.com", existingUserCount: 2, env })).toBe(true);
    expect(isSignupAllowed({ email: "x@example.org", existingUserCount: 2, env })).toBe(true);
    expect(isSignupAllowed({ email: "x@other.org", existingUserCount: 2, env })).toBe(false);
  });
});
