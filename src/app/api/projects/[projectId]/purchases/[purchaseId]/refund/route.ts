import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { refundPurchase, PurchaseNotFoundError } from "@/lib/billing/refund";
import { err, ok } from "@/lib/api/response";
import { logger } from "@/lib/observability/logger";

/**
 * Refund a single one-time purchase. Marks it `refunded`, removing any
 * permanent entitlement it granted.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; purchaseId: string }> }
) {
  const user = await requireUser();
  const { projectId, purchaseId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "operate");
  if (denied) return denied;

  try {
    const result = await refundPurchase(purchaseId, {
      projectId,
      actorType: "platform_user",
      actorId: user.id,
      request: req,
    });
    return ok({ ok: true, status: result.status });
  } catch (error) {
    if (error instanceof PurchaseNotFoundError) {
      return err("NOT_FOUND", "خرید یافت نشد.", 404);
    }
    logger.error("purchase refund failed", {
      module: "billing",
      projectId,
      purchaseId,
      errorMessage: error instanceof Error ? error.name : "unknown",
    });
    return err("INTERNAL_ERROR", "ابطال خرید با خطا مواجه شد.", 500);
  }
}
