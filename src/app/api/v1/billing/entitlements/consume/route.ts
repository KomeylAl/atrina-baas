import { NextRequest } from "next/server";
import { resolveDataPlaneContext, resolveProjectUser, rejectCredentialScope } from "@/lib/auth/project/data-plane";
import { consumeEntitlement } from "@/lib/billing";
import { checkRateLimitOrError } from "@/lib/security/rate-limit";
import { err, ok } from "@/lib/api/response";
import { firstZodIssue } from "@/lib/api/zod";
import { z } from "zod";

const schema = z.object({
  code: z.string().min(1).max(120),
  amount: z.number().int().positive().max(1_000_000_000),
});

/**
 * Consume a quantity of a consumable entitlement owned by the current user.
 */
export async function POST(req: NextRequest) {
  const { ctx } = await resolveDataPlaneContext();
  if (!ctx) return err("UNAUTHORIZED", "کلید API نامعتبر است.", 401);
  const scopeDenied = rejectCredentialScope(ctx.credential, "write");
  if (scopeDenied) return scopeDenied;
  const { user } = await resolveProjectUser(ctx);
  if (!user) return err("UNAUTHORIZED", "نشست نامعتبر.", 401);

  const rl = await checkRateLimitOrError(`${ctx.credential.id}:user:${user.id}`, "billing.consume", 60, 60_000);
  if (rl) return rl;

  let parsed;
  try {
    parsed = schema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  const result = await consumeEntitlement(user.id, parsed.code, parsed.amount);
  if (!result.ok) {
    return err("INSUFFICIENT_BALANCE", "موجودی کافی نیست.", 409, { remaining: result.remaining });
  }
  return ok({ ok: true, remaining: result.remaining });
}
