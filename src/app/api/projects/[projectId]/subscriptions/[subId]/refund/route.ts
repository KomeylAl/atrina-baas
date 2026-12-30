import { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { refundSubscription, SubscriptionNotFoundError } from "@/lib/billing/refund";
import { err, ok } from "@/lib/api/response";
import { logger } from "@/lib/observability/logger";

/**
 * Revoke a subscription (manual refund). The subscription and its verified
 * purchases are marked `refunded` and stop granting entitlements.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; subId: string }> }
) {
  const user = await requireUser();
  const { projectId, subId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "operate");
  if (denied) return denied;

  try {
    const result = await refundSubscription(subId, {
      projectId,
      actorType: "platform_user",
      actorId: user.id,
      request: req,
    });
    return ok({ ok: true, status: result.status });
  } catch (error) {
    if (error instanceof SubscriptionNotFoundError) {
      return err("NOT_FOUND", "اشتراک یافت نشد.", 404);
    }
    logger.error("subscription refund failed", {
      module: "billing",
      projectId,
      subscriptionId: subId,
      errorMessage: error instanceof Error ? error.name : "unknown",
    });
    return err("INTERNAL_ERROR", "ابطال اشتراک با خطا مواجه شد.", 500);
  }
}
