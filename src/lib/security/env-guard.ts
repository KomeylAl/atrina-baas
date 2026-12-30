/**
 * Helpers that are only safe outside production.
 *
 * Store simulation, demo purchase tokens and returning a password reset token
 * in the API response all fall under this rule.
 */
export function isNonProductionEnvironment(environmentType: string): boolean {
  return environmentType === "development" || environmentType === "staging";
}
