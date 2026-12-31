import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { SchemaDefinition } from "@/lib/data/schema";

export type ReferenceValidationResult =
  | { ok: true }
  | { ok: false; error: string };

export function parseTableSchema(raw: string): SchemaDefinition | null {
  try {
    const parsed = JSON.parse(raw) as SchemaDefinition;
    if (!parsed || !Array.isArray(parsed.columns)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Validate every `reference` column in `data` against the records in the
 * same environment. Reference values are DataRecord IDs of the named table.
 */
export async function validateRecordReferences(input: {
  environmentId: string;
  schema: SchemaDefinition;
  data: Record<string, unknown>;
}): Promise<ReferenceValidationResult> {
  for (const col of input.schema.columns) {
    if (col.type !== "reference") continue;
    const value = input.data[col.name];
    if (value === undefined || value === null) continue;
    if (typeof value !== "string" || value.length === 0) {
      return { ok: false, error: `مقدار ستون ${col.name} باید شناسه رکورد مرجع باشد` };
    }
    if (!col.referenceTable) {
      return { ok: false, error: `جدول مرجع برای ستون ${col.name} مشخص نشده است` };
    }

    const targetTable = await db.dataTable.findUnique({
      where: {
        environmentId_name: {
          environmentId: input.environmentId,
          name: col.referenceTable,
        },
      },
      select: { id: true },
    });
    if (!targetTable) {
      return {
        ok: false,
        error: `جدول مرجع «${col.referenceTable}» برای ستون ${col.name} پیدا نشد`,
      };
    }

    const targetRecord = await db.dataRecord.findFirst({
      where: { id: value, dataTableId: targetTable.id },
      select: { id: true },
    });
    if (!targetRecord) {
      return {
        ok: false,
        error: `رکورد مرجع برای ستون ${col.name} در جدول «${col.referenceTable}» پیدا نشد`,
      };
    }
  }
  return { ok: true };
}

export type ReferenceColumn = {
  tableId: string;
  tableName: string;
  referenceTable: string;
  column: string;
  cascade: boolean;
};

/**
 * Collect all reference columns in an environment whose target is `tableName`.
 */
export async function findReferenceColumnsTo(
  client: Prisma.TransactionClient | typeof db,
  environmentId: string,
  tableName: string
): Promise<ReferenceColumn[]> {
  const tables = await client.dataTable.findMany({
    where: { environmentId },
    select: { id: true, name: true, schemaDefinition: true },
  });
  const result: ReferenceColumn[] = [];
  for (const table of tables) {
    const schema = parseTableSchema(table.schemaDefinition);
    if (!schema) continue;
    for (const col of schema.columns) {
      if (col.type !== "reference" || !col.referenceTable) continue;
      if (col.referenceTable !== tableName) continue;
      result.push({
        tableId: table.id,
        tableName: table.name,
        referenceTable: col.referenceTable,
        column: col.name,
        cascade: Boolean(col.referenceCascade),
      });
    }
  }
  return result;
}

export type DeleteRecordResult =
  | { ok: true; deletedIds: string[] }
  | { ok: false; error: string };

/**
 * Delete a record while enforcing foreign-key semantics:
 * - Records referenced by a cascade column are deleted recursively.
 * - If a non-cascade reference still points at this record, deletion is blocked.
 */
export async function deleteRecordWithReferences(input: {
  environmentId: string;
  tableId: string;
  recordId: string;
}): Promise<DeleteRecordResult> {
  return db.$transaction(async (tx) => {
    const tables = await tx.dataTable.findMany({
      where: { environmentId: input.environmentId },
      select: { id: true, name: true, schemaDefinition: true },
    });

    const columns: ReferenceColumn[] = [];
    for (const table of tables) {
      const schema = parseTableSchema(table.schemaDefinition);
      if (!schema) continue;
      for (const col of schema.columns) {
        if (col.type !== "reference" || !col.referenceTable) continue;
        columns.push({
          tableId: table.id,
          tableName: table.name,
          referenceTable: col.referenceTable,
          column: col.name,
          cascade: Boolean(col.referenceCascade),
        });
      }
    }

    const referencesTo = (targetTableId: string): ReferenceColumn[] => {
      const target = tables.find((table) => table.id === targetTableId);
      if (!target) return [];
      return columns.filter((col) => col.referenceTable === target.name);
    };

    const visited = new Set<string>();
    const visiting = new Set<string>();
    const toDelete: string[] = [];

    async function collect(recordId: string, tableId: string): Promise<string | null> {
      if (visited.has(recordId) || visiting.has(recordId)) return null;
      visiting.add(recordId);

      for (const ref of referencesTo(tableId)) {
        const dependentRows = await tx.dataRecord.findMany({
          where: {
            dataTableId: ref.tableId,
            data: { path: [ref.column], equals: recordId },
          },
          select: { id: true },
        });
        if (dependentRows.length === 0) continue;

        if (!ref.cascade) {
          return `این رکورد توسط جدول «${ref.tableName}» (ستون ${ref.column}) ارجاع داده شده و قابل حذف نیست`;
        }
        for (const row of dependentRows) {
          const nested = await collect(row.id, ref.tableId);
          if (nested) return nested;
        }
      }

      visiting.delete(recordId);
      if (!visited.has(recordId)) {
        visited.add(recordId);
        toDelete.push(recordId);
      }
      return null;
    }

    const conflict = await collect(input.recordId, input.tableId);
    if (conflict) return { ok: false, error: conflict };

    if (toDelete.length > 0) {
      await tx.dataRecord.deleteMany({ where: { id: { in: toDelete } } });
    }
    return { ok: true, deletedIds: toDelete };
  });
}
