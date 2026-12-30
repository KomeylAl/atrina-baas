import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export function toJsonValue(value: Record<string, unknown>): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

const COLUMN = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const OPS = ["eq", "neq", "gt", "gte", "lt", "lte", "contains", "in"] as const;
type FilterOp = (typeof OPS)[number];
type Scalar = string | number | boolean;

export type RecordFilter = Record<string, Scalar | Partial<Record<FilterOp, Scalar | Scalar[]>>>;

type Clause = { column: string; op: FilterOp; value: Scalar | Scalar[] };

export function parseRecordFilter(
  raw: string | null
): { ok: true; filter: RecordFilter | null } | { ok: false; error: string } {
  if (!raw) return { ok: true, filter: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "فیلتر باید JSON باشد." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "فیلتر باید یک شیء باشد." };
  }
  const entries = Object.entries(parsed);
  if (entries.length > 8) return { ok: false, error: "حداکثر ۸ شرط فیلتر مجاز است." };

  const filter: RecordFilter = {};
  for (const [key, value] of entries) {
    if (!COLUMN.test(key)) return { ok: false, error: `ستون «${key}» نامعتبر است.` };
    const clauses = clausesFor(key, value);
    if (!clauses.ok) return clauses;
    filter[key] = value as RecordFilter[string];
  }
  return { ok: true, filter };
}

function clausesFor(column: string, value: unknown): { ok: true; clauses: Clause[] } | { ok: false; error: string } {
  if (isScalar(value)) return { ok: true, clauses: [{ column, op: "eq", value }] };
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: `مقدار «${column}» باید رشته، عدد، بولین یا شیء عملگر باشد.` };
  }
  const entries = Object.entries(value);
  if (entries.length === 0) return { ok: false, error: `فیلتر «${column}» خالی است.` };
  const clauses: Clause[] = [];
  for (const [op, raw] of entries) {
    if (!OPS.includes(op as FilterOp)) return { ok: false, error: `عملگر «${op}» برای «${column}» مجاز نیست.` };
    if (op === "in") {
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20 || !raw.every(isScalar)) {
        return { ok: false, error: `عملگر in برای «${column}» باید آرایه‌ای از ۱ تا ۲۰ مقدار ساده باشد.` };
      }
      clauses.push({ column, op: "in", value: raw });
      continue;
    }
    if (!isScalar(raw)) return { ok: false, error: `مقدار «${column}.${op}» باید رشته، عدد یا بولین باشد.` };
    if (op === "contains" && typeof raw !== "string") {
      return { ok: false, error: `عملگر contains برای «${column}» فقط رشته می‌پذیرد.` };
    }
    if ((op === "gt" || op === "gte" || op === "lt" || op === "lte") && typeof raw === "boolean") {
      return { ok: false, error: `عملگر ${op} برای «${column}» بولین نمی‌پذیرد.` };
    }
    clauses.push({ column, op: op as FilterOp, value: raw });
  }
  return { ok: true, clauses };
}

function isScalar(value: unknown): value is Scalar {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

/** Filters pushed into PostgreSQL jsonb. */
export function recordFilterWhere(filter: RecordFilter | null): Prisma.DataRecordWhereInput[] {
  if (!filter) return [];
  const where: Prisma.DataRecordWhereInput[] = [];
  for (const [column, value] of Object.entries(filter)) {
    const parsed = clausesFor(column, value);
    if (!parsed.ok) continue;
    for (const clause of parsed.clauses) where.push(clauseWhere(clause));
  }
  return where;
}

function clauseWhere(clause: Clause): Prisma.DataRecordWhereInput {
  const path = [clause.column];
  const value = clause.value as Prisma.InputJsonValue;
  if (clause.op === "eq") return { data: { path, equals: value } };
  if (clause.op === "neq") return { data: { path, not: value } };
  if (clause.op === "gt") return { data: { path, gt: value } };
  if (clause.op === "gte") return { data: { path, gte: value } };
  if (clause.op === "lt") return { data: { path, lt: value } };
  if (clause.op === "lte") return { data: { path, lte: value } };
  if (clause.op === "contains") return { data: { path, string_contains: String(clause.value) } };
  return {
    OR: (Array.isArray(clause.value) ? clause.value : []).map((item) => ({
      data: { path, equals: item as Prisma.InputJsonValue },
    })),
  };
}

export type RecordSort = { field: string; direction: "asc" | "desc" };

export function parseRecordSort(
  raw: string | null,
  columns: string[]
): { ok: true; sorts: RecordSort[] } | { ok: false; error: string } {
  if (!raw) return { ok: true, sorts: [{ field: "createdAt", direction: "desc" }] };
  const parts = raw.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > 2) {
    return { ok: false, error: "مرتب‌سازی حداکثر دو فیلد می‌پذیرد." };
  }
  const allowed = new Set([...columns, "createdAt", "updatedAt"]);
  const sorts: RecordSort[] = [];
  for (const part of parts) {
    const direction = part.startsWith("-") ? "desc" : "asc";
    const field = part.startsWith("-") ? part.slice(1) : part;
    if (!COLUMN.test(field) || !allowed.has(field)) {
      return { ok: false, error: `مرتب‌سازی «${field}» مجاز نیست.` };
    }
    sorts.push({ field, direction });
  }
  return { ok: true, sorts };
}

function orderSql(sorts: RecordSort[]): Prisma.Sql {
  return Prisma.join(sorts.map((sort) => {
    if (sort.field === "createdAt") return sort.direction === "desc" ? Prisma.sql`"createdAt" DESC` : Prisma.sql`"createdAt" ASC`;
    if (sort.field === "updatedAt") return sort.direction === "desc" ? Prisma.sql`"updatedAt" DESC` : Prisma.sql`"updatedAt" ASC`;
    return sort.direction === "desc"
      ? Prisma.sql`data ->> ${sort.field} DESC`
      : Prisma.sql`data ->> ${sort.field} ASC`;
  }), ", ");
}

function filterSql(filter: RecordFilter | null): Prisma.Sql {
  if (!filter) return Prisma.sql`TRUE`;
  const parts: Prisma.Sql[] = [];
  for (const [column, value] of Object.entries(filter)) {
    const parsed = clausesFor(column, value);
    if (!parsed.ok) continue;
    for (const clause of parsed.clauses) parts.push(clauseSql(clause));
  }
  if (parts.length === 0) return Prisma.sql`TRUE`;
  return Prisma.join(parts, " AND ");
}

function clauseSql(clause: Clause): Prisma.Sql {
  if (clause.op === "eq") return Prisma.sql`data @> ${JSON.stringify({ [clause.column]: clause.value })}::jsonb`;
  if (clause.op === "neq") return Prisma.sql`NOT (data @> ${JSON.stringify({ [clause.column]: clause.value })}::jsonb)`;
  if (clause.op === "contains") {
    const needle = `%${String(clause.value).replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
    return Prisma.sql`COALESCE(data ->> ${clause.column}, '') ILIKE ${needle} ESCAPE '\\'`;
  }
  if (clause.op === "in" && Array.isArray(clause.value)) {
    return Prisma.sql`(${Prisma.join(clause.value.map((item) => Prisma.sql`data @> ${JSON.stringify({ [clause.column]: item })}::jsonb`), " OR ")})`;
  }
  if (typeof clause.value === "number") {
    if (clause.op === "gt") return Prisma.sql`(data ->> ${clause.column})::numeric > ${clause.value}`;
    if (clause.op === "gte") return Prisma.sql`(data ->> ${clause.column})::numeric >= ${clause.value}`;
    if (clause.op === "lt") return Prisma.sql`(data ->> ${clause.column})::numeric < ${clause.value}`;
    return Prisma.sql`(data ->> ${clause.column})::numeric <= ${clause.value}`;
  }
  if (clause.op === "gt") return Prisma.sql`data ->> ${clause.column} > ${clause.value}`;
  if (clause.op === "gte") return Prisma.sql`data ->> ${clause.column} >= ${clause.value}`;
  if (clause.op === "lt") return Prisma.sql`data ->> ${clause.column} < ${clause.value}`;
  return Prisma.sql`data ->> ${clause.column} <= ${String(clause.value)}`;
}

export async function findRecordPage(input: {
  dataTableId: string;
  environmentId?: string;
  ownerUserId?: string;
  filter: RecordFilter | null;
  sorts: RecordSort[];
  page: number;
  pageSize: number;
}): Promise<{ ok: true; ids: string[]; total: number } | { ok: false; error: string }> {
  const page = Number.isFinite(input.page) && input.page > 0 ? Math.floor(input.page) : 1;
  const pageSize = Number.isFinite(input.pageSize) ? Math.min(100, Math.max(1, Math.floor(input.pageSize))) : 20;
  const skip = (page - 1) * pageSize;
  const where = Prisma.sql`
    "dataTableId" = ${input.dataTableId}
    ${input.environmentId ? Prisma.sql`AND "environmentId" = ${input.environmentId}` : Prisma.empty}
    ${input.ownerUserId ? Prisma.sql`AND "ownerUserId" = ${input.ownerUserId}` : Prisma.empty}
    AND ${filterSql(input.filter)}
  `;
  try {
    const [rows, counted] = await Promise.all([
      db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM data_records
        WHERE ${where}
        ORDER BY ${orderSql(input.sorts)}
        OFFSET ${skip} LIMIT ${pageSize}
      `),
      db.$queryRaw<Array<{ total: number }>>(Prisma.sql`
        SELECT COUNT(*)::int AS total FROM data_records
        WHERE ${where}
      `),
    ]);
    return { ok: true, ids: rows.map((row) => row.id), total: Number(counted[0]?.total ?? 0) };
  } catch {
    return { ok: false, error: "فیلتر با نوع مقدارهای این ستون سازگار نیست." };
  }
}

export function readRecordData(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}
