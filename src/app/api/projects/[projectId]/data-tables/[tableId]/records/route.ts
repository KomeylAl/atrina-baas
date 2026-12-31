import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { resolveProjectForUser } from "@/lib/auth/authorization";
import { rejectRole } from "@/lib/auth/roles";
import { recordAudit } from "@/lib/audit";
import { validateRecord, type SchemaDefinition } from "@/lib/data/schema";
import { validateRecordReferences } from "@/lib/data/references";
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

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ projectId: string; tableId: string }> }
) {
  const user = await requireUser();
  const { projectId, tableId } = await params;
  const ctx = await resolveProjectForUser(user, projectId);
  if (!ctx) return err("NOT_FOUND", "پروژه یافت نشد.", 404);
  const denied = rejectRole(ctx.role, "write");
  if (denied) return denied;

  const table = await loadTable(projectId, tableId);
  if (!table) return err("NOT_FOUND", "جدول یافت نشد.", 404);

  let payload: Record<string, unknown>;
  try {
    payload = await req.json() as Record<string, unknown>;
  } catch {
    return err("INVALID_JSON", "بدنه درخواست JSON نامعتبر است.", 400);
  }
  const schema = JSON.parse(table.schemaDefinition) as SchemaDefinition;
  const result = validateRecord(schema, payload, "insert");
  if (!result.ok) return err("VALIDATION_ERROR", result.error, 422);
  const references = await validateRecordReferences({
    environmentId: table.environmentId,
    schema,
    data: result.data,
  });
  if (!references.ok) return err("VALIDATION_ERROR", references.error, 422);

  const record = await db.dataRecord.create({
    data: {
      dataTableId: table.id,
      environmentId: table.environmentId,
      data: toJsonValue(result.data),
      ownerUserId: null,
    },
  });
  await recordAudit({
    actorId: user.id,
    action: "data_record.create",
    resourceType: "data_record",
    resourceId: record.id,
    organizationId: ctx.organization.id,
    projectId,
    environmentId: table.environmentId,
    request: req,
    metadata: { tableId: table.id },
  });
  return ok({
    record: {
      id: record.id,
      data: readRecordData(record.data),
      ownerUserId: record.ownerUserId,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    },
  });
}
