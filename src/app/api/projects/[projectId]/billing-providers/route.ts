import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { listBillingProviders, CAPABILITY_MATRIX } from "@/lib/billing/providers";
import { recordAudit } from "@/lib/audit";
import { BillingConfigKeyError, parseStoreConfigInput, sealStoreConfig, summarizeStoreConfig } from "@/lib/billing/store-config";
import { err, ok } from "@/lib/api/response";
import { z } from "zod";
import { firstZodIssue } from "@/lib/api/zod";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const user = await requireUser();
  const { projectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);

  const url = new URL(req.url);
  const envId = url.searchParams.get("envId");
  const where: Record<string, unknown> = {
    environment: { projectId },
    ...(envId ? { environmentId: envId } : {}),
  };

  const providers = await db.billingProvider.findMany({
    where,
    include: { environment: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return ok({
    providers: providers.map((p) => {
      const summary = p.provider === "cafebazaar" || p.provider === "myket"
        ? summarizeStoreConfig(p.configurationEnc, p.provider)
        : { mode: "simulation" as const, packageName: null, ready: false };
      return {
        id: p.id,
        provider: p.provider,
        displayName: p.displayName,
        status: p.status,
        environment: p.environment,
        createdAt: p.createdAt,
        mode: summary.mode,
        packageName: summary.packageName,
        ready: summary.ready,
      };
    }),
    available: listBillingProviders(),
    capabilities: CAPABILITY_MATRIX,
  });
}

const createSchema = z.object({
  environmentId: z.string().min(1),
  provider: z.enum(["cafebazaar", "myket"]),
  displayName: z.string().min(2).max(80),
  configuration: z.record(z.string(), z.unknown()).default({}),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const user = await requireUser();
  const { projectId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;
  let parsed;
  try {
    parsed = createSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }
  const env = await db.environment.findUnique({ where: { id: parsed.environmentId } });
  if (!env || env.projectId !== projectId) return err("NOT_FOUND", "محیط یافت نشد.", 404);

  let config;
  try {
    config = parseStoreConfigInput(parsed.provider, parsed.configuration);
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "پیکربندی فروشگاه نامعتبر است.", 422);
  }

  let configurationEnc: string;
  try {
    configurationEnc = config.mode === "live"
      ? sealStoreConfig(config)
      : Buffer.from(JSON.stringify({ mode: "simulation" })).toString("base64");
  } catch (error) {
    if (error instanceof BillingConfigKeyError) {
      return err("STORE_NOT_CONFIGURED", "برای ذخیره کلید فروشگاه، BILLING_CONFIG_KEY را روی سرور تنظیم کنید.", 503);
    }
    throw error;
  }

  let provider;
  try {
    provider = await db.billingProvider.create({
      data: {
        environmentId: env.id,
        provider: parsed.provider,
        displayName: parsed.displayName,
        status: "active",
        configurationEnc,
      },
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      return err(
        "PROVIDER_EXISTS",
        "این فروشگاه قبلاً برای همین محیط ثبت شده است. می‌توانید آن را ویرایش کنید.",
        409
      );
    }
    throw error;
  }
  const summary = summarizeStoreConfig(configurationEnc, parsed.provider);

  await recordAudit({
    actorId: user.id,
    action: "billing_provider.create",
    resourceType: "billing_provider",
    resourceId: provider.id,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: env.id,
    request: req,
    metadata: { provider: provider.provider, displayName: provider.displayName },
  });

  return ok({
    provider: {
      id: provider.id,
      provider: provider.provider,
      displayName: provider.displayName,
      status: provider.status,
      mode: summary.mode,
      packageName: summary.packageName,
      ready: summary.ready,
    },
  });
}
