import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { validateRecord, type SchemaDefinition } from "@/lib/data/schema";
import { validateRecordReferences, deleteRecordWithReferences } from "@/lib/data/references";
import { readRecordData, toJsonValue } from "@/lib/data/record-filter";
import { err, ok } from "@/lib/api/response";

async function loadTable(projectId: string, tableId: string) {
  const table = await db.dataTable.findUnique({
    where: { id: tableId },
    include: { environment: true },
  });
  if (!table || table.environment.projectId !== projectId) return null;
  return table;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; tableId: string; recordId: string }> }
) {
  const user = await requireUser();
  const { projectId, tableId, recordId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const table = await loadTable(projectId, tableId);
  if (!table) return err("NOT_FOUND", "جدول یافت نشد.", 404);
  const record = await db.dataRecord.findUnique({ where: { id: recordId } });
  if (!record || record.dataTableId !== table.id) return err("NOT_FOUND", "رکورد یافت نشد.", 404);

  let payload: Record<string, unknown>;
  try {
    payload = await req.json() as Record<string, unknown>;
  } catch {
    return err("INVALID_JSON", "بدنه درخواست JSON نامعتبر است.", 400);
  }
  const schema = JSON.parse(table.schemaDefinition) as SchemaDefinition;
  const result = validateRecord(schema, payload, "update");
  if (!result.ok) return err("VALIDATION_ERROR", result.error, 422);
  const current = readRecordData(record.data);
  const merged = {
    ...(current && typeof current === "object" && !Array.isArray(current) ? current as Record<string, unknown> : {}),
    ...result.data,
  };
  const references = await validateRecordReferences({
    environmentId: table.environmentId,
    schema,
    data: merged,
  });
  if (!references.ok) return err("VALIDATION_ERROR", references.error, 422);

  const updated = await db.dataRecord.update({
    where: { id: record.id },
    data: { data: toJsonValue(merged) },
  });
  await recordAudit({
    actorId: user.id,
    action: "data_record.update",
    resourceType: "data_record",
    resourceId: record.id,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: table.environmentId,
    request: req,
  });
  return ok({
    record: {
      id: updated.id,
      data: readRecordData(updated.data),
      ownerUserId: updated.ownerUserId,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    },
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; tableId: string; recordId: string }> }
) {
  const user = await requireUser();
  const { projectId, tableId, recordId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const table = await loadTable(projectId, tableId);
  if (!table) return err("NOT_FOUND", "جدول یافت نشد.", 404);
  const record = await db.dataRecord.findUnique({ where: { id: recordId } });
  if (!record || record.dataTableId !== table.id) return err("NOT_FOUND", "رکورد یافت نشد.", 404);

  const deleted = await deleteRecordWithReferences({
    environmentId: table.environmentId,
    tableId: table.id,
    recordId: record.id,
  });
  if (!deleted.ok) return err("REFERENCE_CONFLICT", deleted.error, 409);
  await recordAudit({
    actorId: user.id,
    action: "data_record.delete",
    resourceType: "data_record",
    resourceId: record.id,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: table.environmentId,
    request: req,
  });
  return ok({ ok: true });
}
