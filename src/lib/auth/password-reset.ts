import { randomBytes } from "crypto";
import { hashSecret } from "@/lib/security/crypto";

/**
 * Project-user password reset tokens.
 *
 * Only a SHA-256 hash is stored. Tokens are single-use and short-lived, and a
 * new request invalidates the previous one.
 */
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

export type CreatedResetToken = {
  token: string;
  tokenHash: string;
  expiresAt: Date;
};

export function createPasswordResetToken(now: Date = new Date()): CreatedResetToken {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashSecret(token),
    expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
  };
}

export function isPasswordResetUsable(
  record: { expiresAt: Date; usedAt?: Date | null },
  now: Date = new Date()
): boolean {
  if (record.usedAt) return false;
  return record.expiresAt.getTime() > now.getTime();
}
