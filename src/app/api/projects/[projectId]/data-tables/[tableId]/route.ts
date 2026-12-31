import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { validateSchema } from "@/lib/data/schema";
import { findReferenceColumnsTo } from "@/lib/data/references";
import { err, ok } from "@/lib/api/response";
import { findRecordPage, parseRecordFilter, parseRecordSort, readRecordData } from "@/lib/data/record-filter";
import { z } from "zod";
import { firstZodIssue } from "@/lib/api/zod";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; tableId: string }> }
) {
  const user = await requireUser();
  const { projectId, tableId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);

  const table = await db.dataTable.findUnique({
    where: { id: tableId },
    include: { policies: true, environment: { select: { id: true, name: true, projectId: true } } },
  });
  if (!table || table.environment.projectId !== projectId) {
    return err("NOT_FOUND", "جدول یافت نشد.", 404);
  }

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1"));
  const pageSize = Math.min(100, Number(url.searchParams.get("pageSize") ?? "20"));
  const parsedFilter = parseRecordFilter(url.searchParams.get("filter"));
  if (!parsedFilter.ok) return err("VALIDATION_ERROR", parsedFilter.error, 422);
  const schema = JSON.parse(table.schemaDefinition) as { columns?: Array<{ name: string }> };
  const parsedSort = parseRecordSort(url.searchParams.get("sort"), (schema.columns ?? []).map((column) => column.name));
  if (!parsedSort.ok) return err("VALIDATION_ERROR", parsedSort.error, 422);
  const pageResult = await findRecordPage({
    dataTableId: tableId,
    filter: parsedFilter.filter,
    sorts: parsedSort.sorts,
    page,
    pageSize,
  });
  if (!pageResult.ok) return err("VALIDATION_ERROR", pageResult.error, 422);
  const records = pageResult.ids.length === 0 ? [] : await db.dataRecord.findMany({
    where: { id: { in: pageResult.ids } },
  });
  const byId = new Map(records.map((record) => [record.id, record]));
  const ordered = pageResult.ids.map((id) => byId.get(id)).filter((record) => record !== undefined);
  const total = pageResult.total;

  return ok({
    table: {
      id: table.id,
      name: table.name,
      displayName: table.displayName,
      schemaDefinition: JSON.parse(table.schemaDefinition),
      status: table.status,
      environment: table.environment,
      policies: table.policies,
    },
    records: ordered.map((r) => ({
      id: r.id,
      data: readRecordData(r.data),
      ownerUserId: r.ownerUserId,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
    total,
    page,
    pageSize,
  });
}

const policySchema = z.object({
  operation: z.enum(["select", "insert", "update", "delete"]),
  subject: z.enum(["anonymous", "authenticated", "service", "owner"]),
  enabled: z.boolean(),
});

const patchSchema = z.object({
  name: z.string().min(1).max(64).regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, "نام جدول نامعتبر").optional(),
  displayName: z.string().max(80).nullable().optional(),
  schemaDefinition: z.unknown().optional(),
  policies: z.array(policySchema).max(16).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; tableId: string }> }
) {
  const user = await requireUser();
  const { projectId, tableId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const table = await db.dataTable.findUnique({
    where: { id: tableId },
    include: { environment: true, _count: { select: { records: true } } },
  });
  if (!table || table.environment.projectId !== projectId) {
    return err("NOT_FOUND", "جدول یافت نشد.", 404);
  }

  let parsed;
  try {
    parsed = patchSchema.parse(await req.json());
  } catch (e) {
    return err("VALIDATION_ERROR", firstZodIssue(e) ?? "ورودی نامعتبر", 422);
  }

  const data: { name?: string; displayName?: string | null; schemaDefinition?: string } = {};
  if (parsed.name && parsed.name !== table.name) {
    if (table._count.records > 0) {
      return err("NAME_LOCKED", "این جدول رکورد دارد و نام API آن قابل تغییر نیست.", 409);
    }
    const incomingRefs = await findReferenceColumnsTo(db, table.environmentId, table.name);
    if (incomingRefs.some((ref) => ref.tableId !== table.id)) {
      return err(
        "TABLE_REFERENCED",
        "این جدول توسط جدول دیگری ارجاع داده می‌شود و نام آن قابل تغییر نیست.",
        409
      );
    }
    const existing = await db.dataTable.findUnique({
      where: { environmentId_name: { environmentId: table.environmentId, name: parsed.name } },
    });
    if (existing) return err("NAME_IN_USE", "نام جدول تکراری است.", 409);
    data.name = parsed.name;
  }
  if (parsed.displayName !== undefined) data.displayName = parsed.displayName;
  if (parsed.schemaDefinition !== undefined) {
    const schemaResult = validateSchema(parsed.schemaDefinition);
    if (!schemaResult.ok) return err("SCHEMA_INVALID", schemaResult.error, 422);
    data.schemaDefinition = JSON.stringify(schemaResult.schema);
  }
  if (parsed.policies) {
    const seen = new Set<string>();
    for (const policy of parsed.policies) {
      const key = `${policy.operation}:${policy.subject}`;
      if (seen.has(key)) return err("VALIDATION_ERROR", "سیاست تکراری است.", 422);
      seen.add(key);
    }
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.dataTable.update({ where: { id: table.id }, data });
    if (parsed.policies) {
      await tx.dataPolicy.deleteMany({ where: { dataTableId: table.id } });
      if (parsed.policies.length > 0) {
        await tx.dataPolicy.createMany({
          data: parsed.policies.map((policy) => ({
            dataTableId: table.id,
            operation: policy.operation,
            subject: policy.subject,
            enabled: policy.enabled,
            policyDefinition: "{}",
          })),
        });
      }
    }
    return row;
  });
  await recordAudit({
    actorId: user.id,
    action: "data_table.update",
    resourceType: "data_table",
    resourceId: table.id,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: table.environmentId,
    request: req,
    metadata: { name: updated.name },
  });

  return ok({
    table: {
      id: updated.id,
      name: updated.name,
      displayName: updated.displayName,
      schemaDefinition: JSON.parse(updated.schemaDefinition),
      status: updated.status,
    },
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; tableId: string }> }
) {
  const user = await requireUser();
  const { projectId, tableId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;
  const table = await db.dataTable.findUnique({ where: { id: tableId } });
  if (!table) return err("NOT_FOUND", "جدول یافت نشد.", 404);

  const env = await db.environment.findUnique({ where: { id: table.environmentId } });
  if (!env || env.projectId !== projectId) return err("NOT_FOUND", "جدول یافت نشد.", 404);

  const incomingRefs = await findReferenceColumnsTo(db, table.environmentId, table.name);
  const externalRefs = incomingRefs.filter((ref) => ref.tableId !== table.id);
  if (externalRefs.length > 0) {
    return err(
      "TABLE_REFERENCED",
      `این جدول توسط جدول «${externalRefs[0].tableName}» (ستون ${externalRefs[0].column}) ارجاع داده می‌شود و قابل حذف نیست.`,
      409
    );
  }

  await db.dataTable.delete({ where: { id: tableId } });
  return ok({ ok: true });
}
