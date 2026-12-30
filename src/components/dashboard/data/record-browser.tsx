"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { type ColumnDef } from "@/lib/data/schema";
import { formatDateShort } from "@/lib/utils/format";

type RecordRow = {
  id: string;
  data: Record<string, unknown>;
  ownerUserId: string | null;
  createdAt: string;
  updatedAt: string;
};

const OPS = [
  { id: "eq", label: "برابر" },
  { id: "neq", label: "نابرابر" },
  { id: "gt", label: "بزرگ‌تر" },
  { id: "gte", label: "بزرگ‌تر یا برابر" },
  { id: "lt", label: "کوچک‌تر" },
  { id: "lte", label: "کوچک‌تر یا برابر" },
  { id: "contains", label: "شامل" },
  { id: "in", label: "یکی از" },
] as const;

export function RecordBrowser({
  projectId,
  tableId,
  columns,
}: {
  projectId: string;
  tableId: string;
  columns: ColumnDef[];
}) {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("-createdAt");
  const [filterColumn, setFilterColumn] = useState(columns[0]?.name ?? "");
  const [filterOp, setFilterOp] = useState<(typeof OPS)[number]["id"]>("eq");
  const [filterValue, setFilterValue] = useState("");
  const [appliedFilter, setAppliedFilter] = useState("");
  const [editor, setEditor] = useState<{ id: string | null; values: Record<string, string> } | null>(null);
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["table-records", projectId, tableId, page, sort, appliedFilter],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), pageSize: "20", sort });
      if (appliedFilter) params.set("filter", appliedFilter);
      const response = await fetch(`/api/projects/${projectId}/data-tables/${tableId}?${params.toString()}`);
      const json = await response.json();
      if (!response.ok) throw new Error(json.error?.message ?? "رکوردها خوانده نشد");
      return json.data as { records: RecordRow[]; total: number; page: number; pageSize: number };
    },
  });

  const records = data?.records ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (data?.pageSize ?? 20)));
  const visibleColumns = columns.slice(0, 4);

  function applyFilter() {
    if (!filterColumn || !filterValue.trim()) {
      setAppliedFilter("");
      setPage(1);
      return;
    }
    const parsed = parseFilterValue(filterOp, filterValue);
    const body = filterOp === "eq" ? { [filterColumn]: parsed } : { [filterColumn]: { [filterOp]: parsed } };
    setAppliedFilter(JSON.stringify(body));
    setPage(1);
  }

  function openCreate() {
    setEditor({ id: null, values: Object.fromEntries(columns.map((column) => [column.name, ""])) });
  }

  function openEdit(row: RecordRow) {
    setEditor({
      id: row.id,
      values: Object.fromEntries(columns.map((column) => [column.name, displayValue(row.data[column.name])])),
    });
  }

  async function saveRecord() {
    if (!editor || saving) return;
    const payload: Record<string, unknown> = {};
    for (const column of columns) {
      const raw = editor.values[column.name] ?? "";
      if (raw.trim() === "") continue;
      const parsed = coerceColumn(column, raw);
      if (!parsed.ok) {
        toast.error(parsed.error);
        return;
      }
      payload[column.name] = parsed.value;
    }
    setSaving(true);
    try {
      const url = editor.id
        ? `/api/projects/${projectId}/data-tables/${tableId}/records/${editor.id}`
        : `/api/projects/${projectId}/data-tables/${tableId}/records`;
      const response = await fetch(url, {
        method: editor.id ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) {
        toast.error(json.error?.message ?? "ذخیره نشد");
        return;
      }
      toast.success(editor.id ? "رکورد ویرایش شد" : "رکورد ساخته شد");
      setEditor(null);
      qc.invalidateQueries({ queryKey: ["table-records", projectId, tableId] });
      qc.invalidateQueries({ queryKey: ["data-table", projectId, tableId] });
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("این رکورد حذف شود؟")) return;
    const response = await fetch(`/api/projects/${projectId}/data-tables/${tableId}/records/${id}`, { method: "DELETE" });
    const json = await response.json();
    if (!response.ok) {
      toast.error(json.error?.message ?? "حذف نشد");
      return;
    }
    toast.success("رکورد حذف شد");
    qc.invalidateQueries({ queryKey: ["table-records", projectId, tableId] });
    qc.invalidateQueries({ queryKey: ["data-table", projectId, tableId] });
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        {columns.length > 0 && (
          <div>
            <Label className="text-xs">ستون</Label>
            <Select value={filterColumn} onValueChange={setFilterColumn}>
              <SelectTrigger className="mt-1.5 w-40 bg-card/40"><SelectValue placeholder="ستون" /></SelectTrigger>
              <SelectContent>
                {columns.map((column) => <SelectItem key={column.name} value={column.name}>{column.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        <div>
          <Label className="text-xs">عملگر</Label>
          <Select value={filterOp} onValueChange={(value) => setFilterOp(value as typeof filterOp)}>
            <SelectTrigger className="mt-1.5 w-40 bg-card/40"><SelectValue /></SelectTrigger>
            <SelectContent>
              {OPS.map((op) => <SelectItem key={op.id} value={op.id}>{op.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex-1 min-w-40">
          <Label className="text-xs">مقدار</Label>
          <Input value={filterValue} onChange={(event) => setFilterValue(event.target.value)} placeholder={filterOp === "in" ? "a, b, c" : ""} className="mt-1.5 bg-card/40" />
        </div>
        <Button variant="outline" onClick={applyFilter} disabled={columns.length === 0}>اعمال فیلتر</Button>
        <div>
          <Label className="text-xs">مرتب‌سازی</Label>
          <Select value={sort} onValueChange={(value) => { setSort(value); setPage(1); }}>
            <SelectTrigger className="mt-1.5 w-48 bg-card/40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="-createdAt">جدیدترین ساخت</SelectItem>
              <SelectItem value="createdAt">قدیمی‌ترین ساخت</SelectItem>
              <SelectItem value="-updatedAt">آخرین ویرایش</SelectItem>
              {columns.map((column) => (
                <SelectItem key={column.name} value={column.name}>{column.name} صعودی</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button className="gap-1.5" onClick={openCreate}><Plus className="size-4" /> رکورد جدید</Button>
      </div>

      {isLoading ? (
        <div className="py-16 flex justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
      ) : records.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">رکوردی با این فیلتر نیست.</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border/70">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60 text-muted-foreground text-xs">
                {visibleColumns.map((column) => <th key={column.name} className="text-right font-medium px-3 py-2">{column.name}</th>)}
                <th className="text-right font-medium px-3 py-2">ساخت</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {records.map((row) => (
                <tr key={row.id} className="border-b border-border/40 hover:bg-muted/30">
                  {visibleColumns.map((column) => (
                    <td key={column.name} className="px-3 py-2 max-w-48 truncate">{displayValue(row.data?.[column.name]) || "—"}</td>
                  ))}
                  <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{formatDateShort(row.createdAt)}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => openEdit(row)}>ویرایش</Button>
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove(row.id)}>
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{total} رکورد</span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>قبلی</Button>
          <span>{page} / {pages}</span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((current) => current + 1)}>بعدی</Button>
        </div>
      </div>

      <Dialog open={!!editor} onOpenChange={(open) => { if (!open) setEditor(null); }}>
        <DialogContent className="sm:max-w-lg max-h-[min(85svh,720px)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editor?.id ? "ویرایش رکورد" : "رکورد جدید"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {columns.map((column) => (
              <div key={column.name}>
                <Label className="text-xs">{column.name}{column.required ? " *" : ""}</Label>
                {column.type === "boolean" ? (
                  <Select
                    value={editor?.values[column.name] || "unset"}
                    onValueChange={(value) => setEditor((current) => current ? { ...current, values: { ...current.values, [column.name]: value === "unset" ? "" : value } } : current)}
                  >
                    <SelectTrigger className="mt-1.5 bg-card/40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unset">خالی</SelectItem>
                      <SelectItem value="true">true</SelectItem>
                      <SelectItem value="false">false</SelectItem>
                    </SelectContent>
                  </Select>
                ) : column.type === "enum" ? (
                  <Select
                    value={editor?.values[column.name] || "unset"}
                    onValueChange={(value) => setEditor((current) => current ? { ...current, values: { ...current.values, [column.name]: value === "unset" ? "" : value } } : current)}
                  >
                    <SelectTrigger className="mt-1.5 bg-card/40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unset">خالی</SelectItem>
                      {(column.enumValues ?? []).map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={editor?.values[column.name] ?? ""}
                    onChange={(event) => setEditor((current) => current ? { ...current, values: { ...current.values, [column.name]: event.target.value } } : current)}
                    className="mt-1.5 bg-card/40"
                    placeholder={column.type === "json" ? "{\"key\":\"value\"}" : column.type}
                  />
                )}
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditor(null)}>انصراف</Button>
            <Button onClick={saveRecord} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : "ذخیره"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function displayValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function parseFilterValue(op: string, raw: string): string | number | boolean | Array<string | number | boolean> {
  if (op === "in") {
    return raw.split(",").map((item) => coerceScalar(item.trim())).filter((item) => item !== "");
  }
  return coerceScalar(raw.trim());
}

function coerceScalar(raw: string): string | number | boolean {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  return raw;
}

function coerceColumn(column: ColumnDef, raw: string): { ok: true; value: unknown } | { ok: false; error: string } {
  if (column.type === "integer" || column.type === "decimal") {
    const value = Number(raw);
    if (!Number.isFinite(value)) return { ok: false, error: `${column.name} عدد نیست` };
    if (column.type === "integer" && !Number.isInteger(value)) return { ok: false, error: `${column.name} باید صحیح باشد` };
    return { ok: true, value };
  }
  if (column.type === "boolean") {
    if (raw !== "true" && raw !== "false") return { ok: false, error: `${column.name} باید true یا false باشد` };
    return { ok: true, value: raw === "true" };
  }
  if (column.type === "json") {
    try {
      const value = JSON.parse(raw);
      if (typeof value !== "object" || value === null) return { ok: false, error: `${column.name} باید آبجکت یا آرایه باشد` };
      return { ok: true, value };
    } catch {
      return { ok: false, error: `${column.name} JSON نامعتبر است` };
    }
  }
  return { ok: true, value: raw };
}
