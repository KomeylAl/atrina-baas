import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { BillingConfigKeyError, parseStoreConfigInput, sealStoreConfig, summarizeStoreConfig } from "@/lib/billing/store-config";
import { err, ok } from "@/lib/api/response";
import { firstZodIssue } from "@/lib/api/zod";
import { z } from "zod";

const updateSchema = z.object({
  displayName: z.string().min(2).max(80).optional(),
  status: z.enum(["active", "inactive"]).optional(),
  configuration: z.record(z.string(), z.unknown()).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; providerId: string }> }
) {
  const user = await requireUser();
  const { projectId, providerId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  let parsed;
  try {
    parsed = updateSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  const provider = await db.billingProvider.findUnique({
    where: { id: providerId },
    include: { environment: { select: { projectId: true } } },
  });
  if (!provider || provider.environment.projectId !== projectId) {
    return err("NOT_FOUND", "فروشگاه یافت نشد.", 404);
  }

  const data: { displayName?: string; status?: string; configurationEnc?: string } = {};
  if (parsed.displayName !== undefined) data.displayName = parsed.displayName;
  if (parsed.status !== undefined) data.status = parsed.status;

  if (parsed.configuration !== undefined) {
    let config;
    try {
      config = parseStoreConfigInput(provider.provider as "cafebazaar" | "myket", parsed.configuration);
    } catch (e) {
      return err("VALIDATION_ERROR", firstZodIssue(e) ?? "پیکربندی فروشگاه نامعتبر است.", 422);
    }
    try {
      data.configurationEnc = config.mode === "live"
        ? sealStoreConfig(config)
        : Buffer.from(JSON.stringify({ mode: "simulation" })).toString("base64");
    } catch (error) {
      if (error instanceof BillingConfigKeyError) {
        return err("STORE_NOT_CONFIGURED", "برای ذخیره کلید فروشگاه، BILLING_CONFIG_KEY را روی سرور تنظیم کنید.", 503);
      }
      throw error;
    }
  }

  const updated = await db.billingProvider.update({ where: { id: providerId }, data });
  const summary = summarizeStoreConfig(updated.configurationEnc, updated.provider as "cafebazaar" | "myket");

  await recordAudit({
    actorId: user.id,
    action: "billing_provider.update",
    resourceType: "billing_provider",
    resourceId: providerId,
    organizationId: ctx.organization.id,
    projectId,
    request: req,
    metadata: { provider: updated.provider },
  });

  return ok({
    provider: {
      id: updated.id,
      provider: updated.provider,
      displayName: updated.displayName,
      status: updated.status,
      mode: summary.mode,
      packageName: summary.packageName,
      ready: summary.ready,
    },
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; providerId: string }> }
) {
  const user = await requireUser();
  const { projectId, providerId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const provider = await db.billingProvider.findUnique({
    where: { id: providerId },
    include: { environment: { select: { projectId: true } } },
  });
  if (!provider || provider.environment.projectId !== projectId) {
    return err("NOT_FOUND", "فروشگاه یافت نشد.", 404);
  }

  await db.billingProvider.delete({ where: { id: providerId } });

  await recordAudit({
    actorId: user.id,
    action: "billing_provider.delete",
    resourceType: "billing_provider",
    resourceId: providerId,
    organizationId: ctx.organization.id,
    projectId,
    request: req,
    metadata: { provider: provider.provider },
  });

  return ok({ ok: true });
}
