"use client";

import { useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

const OPERATIONS = [
  { id: "select", label: "خواندن" },
  { id: "insert", label: "درج" },
  { id: "update", label: "ویرایش" },
  { id: "delete", label: "حذف" },
] as const;

const SUBJECTS = [
  { id: "anonymous", label: "هر دارنده کلید", hint: "بدون نشست کاربر" },
  { id: "authenticated", label: "کاربر واردشده", hint: "نشست کاربر پروژه" },
  { id: "owner", label: "مالک رکورد", hint: "همان کاربر صاحب رکورد" },
  { id: "service", label: "کلید سرویس", hint: "کلید سرور یا مدیر" },
] as const;

type Policy = { operation: string; subject: string; enabled: boolean };

export function PolicyEditor({
  projectId,
  tableId,
  policies,
  onSaved,
}: {
  projectId: string;
  tableId: string;
  policies: Policy[];
  onSaved: () => void;
}) {
  const [grid, setGrid] = useState<Record<string, boolean>>(() => {
    const next: Record<string, boolean> = {};
    for (const operation of OPERATIONS) {
      for (const subject of SUBJECTS) next[`${operation.id}:${subject.id}`] = false;
    }
    for (const policy of policies) {
      if (policy.enabled) next[`${policy.operation}:${policy.subject}`] = true;
    }
    return next;
  });
  const [saving, setSaving] = useState(false);

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      const body = OPERATIONS.flatMap((operation) => SUBJECTS.map((subject) => ({
        operation: operation.id,
        subject: subject.id,
        enabled: !!grid[`${operation.id}:${subject.id}`],
      })));
      const response = await fetch(`/api/projects/${projectId}/data-tables/${tableId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ policies: body }),
      });
      const json = await response.json();
      if (!response.ok) {
        toast.error(json.error?.message ?? "سیاست ذخیره نشد");
        return;
      }
      toast.success("سیاست دسترسی ذخیره شد");
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground leading-6 max-w-2xl">
          برای هر عمل، هر موضوعی که روشن باشد اجازه دارد. اگر هیچ خانه‌ای برای یک عمل روشن نباشد، آن عمل رد می‌شود. رکوردی که از داشبورد ساخته شود مالک کاربری ندارد.
        </p>
        <Button className="gap-1.5 shrink-0" onClick={save} disabled={saving}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          ذخیره سیاست
        </Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border/70">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/60 text-xs text-muted-foreground">
              <th className="text-right font-medium px-3 py-2">عمل</th>
              {SUBJECTS.map((subject) => (
                <th key={subject.id} className="text-right font-medium px-3 py-2">
                  <div>{subject.label}</div>
                  <div className="font-normal">{subject.hint}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {OPERATIONS.map((operation) => (
              <tr key={operation.id} className="border-b border-border/40">
                <td className="px-3 py-3 font-medium">{operation.label}</td>
                {SUBJECTS.map((subject) => {
                  const key = `${operation.id}:${subject.id}`;
                  return (
                    <td key={subject.id} className="px-3 py-3">
                      <Switch
                        checked={!!grid[key]}
                        onCheckedChange={(checked) => setGrid((current) => ({ ...current, [key]: checked }))}
                        aria-label={`${operation.label} برای ${subject.label}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
