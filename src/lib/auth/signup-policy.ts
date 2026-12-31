/**
 * Controls who may create a dashboard account.
 *
 * - ALLOW_PUBLIC_SIGNUP=true opens self-service signup.
 * - SIGNUP_ALLOWED_EMAILS is a comma-separated allowlist; entries may be
 *   exact addresses (`ali@atrinadev.com`) or domains (`@atrinadev.com`).
 * - The first ever account is always allowed so a fresh install can bootstrap
 *   its owner.
 */
export function isSignupAllowed(input: {
  email: string;
  existingUserCount: number;
  env?: NodeJS.ProcessEnv;
}): boolean {
  const env = input.env ?? process.env;
  if (env.ALLOW_PUBLIC_SIGNUP === "true") return true;
  if (input.existingUserCount === 0) return true;

  const raw = env.SIGNUP_ALLOWED_EMAILS ?? "";
  const email = input.email.toLowerCase().trim();
  const entries = raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  for (const entry of entries) {
    if (entry === "*") return true;
    if (entry === email) return true;
    if (entry.startsWith("@") && email.endsWith(entry)) return true;
  }
  return false;
}
