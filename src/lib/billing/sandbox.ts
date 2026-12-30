/** Simulated store verification is only allowed outside production. */
import { isNonProductionEnvironment } from "@/lib/security/env-guard";

export function environmentAllowsStoreSimulation(environmentType: string): boolean {
  return isNonProductionEnvironment(environmentType);
}
