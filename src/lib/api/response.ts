/**
 * Tiny helpers for API routes — return JSON responses with consistent envelopes.
 */

/**
 * Serialize BigInt (Prisma Int64 money columns) as JSON-safe numbers. Values
 * beyond Number.MAX_SAFE_INTEGER fall back to a string to avoid precision loss.
 */
function jsonReplacer(_key: string, value: unknown): unknown {
  if (typeof value === "bigint") {
    return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value.toString();
  }
  return value;
}

export function ok<T>(data: T, init?: ResponseInit): Response {
  return new Response(JSON.stringify({ ok: true, data }, jsonReplacer), {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
}

export function err(
  code: string,
  message: string,
  status = 400,
  extra?: Record<string, unknown>
): Response {
  return new Response(
    JSON.stringify({ ok: false, error: { code, message, ...extra } }, jsonReplacer),
    {
      status,
      headers: { "content-type": "application/json" },
    }
  );
}

export type ApiError = { code: string; message: string };
