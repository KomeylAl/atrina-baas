import { ZodError } from "zod";

/**
 * Zod v4 removed `ZodError.errors` in favor of `ZodError.issues`.
 * Return the first issue message, or null when the error is not a ZodError.
 */
export function firstZodIssue(error: unknown): string | null {
  if (error instanceof ZodError) {
    return error.issues[0]?.message ?? null;
  }
  return null;
}
