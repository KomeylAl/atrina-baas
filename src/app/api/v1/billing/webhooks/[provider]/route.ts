import { NextRequest } from "next/server";
import { err } from "@/lib/api/response";

/**
 * Inbound billing-provider webhooks.
 *
 * Cafe Bazaar and Myket do not deliver webhooks (see the capability matrix);
 * server-to-server verification and the reconciliation cron cover renewal and
 * expiry instead. This route exists so the surface is explicit, but it always
 * answers "not supported".
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  return err(
    "WEBHOOKS_NOT_SUPPORTED",
    `فروشگاه «${provider}» وب‌هوک ورودی ارائه نمی‌دهد؛ از احراز سمت سرور و cron تطبیق استفاده کنید.`,
    404
  );
}
