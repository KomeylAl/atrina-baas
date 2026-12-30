"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Upload,
  FileIcon,
  Trash2,
  Loader2,
  HardDrive,
  Download,
  CloudUpload,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState, EnvPicker, SectionHeader, Shimmer } from "@/components/dashboard/widgets/common";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { formatNumber, timeAgo } from "@/lib/utils/format";
import { useState, useRef } from "react";
import { cn } from "@/lib/utils";

type ObjectRow = {
  id: string;
  key: string;
  fileName: string;
  contentType: string;
  size: number;
  ownerUserId: string | null;
  environment: { id: string; name: string };
  createdAt: string;
};

export function StorageSection({
  projectId,
  environments,
}: {
  projectId: string;
  environments: Array<{ id: string; name: string }>;
}) {
  const qc = useQueryClient();
  const [envId, setEnvId] = useState<string | null>(environments[0]?.id ?? null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [deletingObject, setDeletingObject] = useState<ObjectRow | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data, isLoading } = useQuery<{ objects: ObjectRow[]; totalBytes: number; count: number }>({
    queryKey: ["project-storage", projectId, envId],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (envId) params.set("envId", envId);
      const response = await fetch(`/api/projects/${projectId}/storage/objects?${params.toString()}`);
      const json = await response.json();
      if (!response.ok) throw new Error(json.error?.message);
      return json.data;
    },
    staleTime: 0,
    refetchOnMount: true,
    retry: 1,
  });

  async function handleUpload(file: File) {
    if (!envId) return toast.error("یک محیط انتخاب کنید");
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("environmentId", envId);
      formData.append("file", file);
      const response = await fetch(`/api/projects/${projectId}/storage/objects`, {
        method: "POST",
        body: formData,
      });
      const json = await response.json();
      if (!response.ok) return toast.error(json.error?.message ?? "خطا در آپلود");
      toast.success("فایل آپلود شد");
      qc.invalidateQueries({ queryKey: ["project-storage", projectId, envId] });
      qc.invalidateQueries({ queryKey: ["project-quotas", projectId, envId] });
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete() {
    if (!deletingObject) return;
    const response = await fetch(
      `/api/projects/${projectId}/storage/objects/${deletingObject.id}`,
      { method: "DELETE" }
    );
    const json = await response.json();
    if (!response.ok) {
      toast.error(json.error?.message ?? "خطا");
      return;
    }
    toast.success("فایل حذف شد");
    setDeletingObject(null);
    qc.invalidateQueries({ queryKey: ["project-storage", projectId, envId] });
    qc.invalidateQueries({ queryKey: ["project-quotas", projectId, envId] });
  }

  const objects = data?.objects ?? [];

  return (
    <div className="space-y-4">
      <SectionHeader
        title="ذخیره‌سازی"
        description="فایل‌های پروژه را آپلود، دانلود و مدیریت کنید. فایل‌ها به محیط انتخابی متصل هستند."
        action={
          <div>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) handleUpload(file);
                event.target.value = "";
              }}
            />
            <Button
              size="sm"
              className="gap-2"
              disabled={!envId || uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
              آپلود فایل
            </Button>
          </div>
        }
      />

      <EnvPicker environments={environments} value={envId} onChange={setEnvId} />

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="surface-card rounded-xl p-4">
          <div className="text-[10.5px] text-muted-foreground">تعداد فایل</div>
          <div className="numeric mt-1 text-2xl font-bold">{formatNumber(data?.count ?? 0)}</div>
        </div>
        <div className="surface-card rounded-xl p-4">
          <div className="text-[10.5px] text-muted-foreground">حجم کل</div>
          <div className="numeric mt-1 text-2xl font-bold">{formatBytes(data?.totalBytes ?? 0)}</div>
        </div>
      </div>

      <div
        className={cn(
          "flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-8 text-center transition-colors",
          dragging
            ? "border-primary/60 bg-primary/8"
            : "border-border/70 bg-card/20 hover:border-primary/30"
        )}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files?.[0];
          if (file) handleUpload(file);
        }}
      >
        <span className="flex size-11 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
          <CloudUpload className="size-5" />
        </span>
        <p className="mt-3 text-[12.5px] font-medium">فایل را اینجا رها کنید</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          حداکثر ۲۵ مگابایت · ذخیره در محیط {environments.find((environment) => environment.id === envId)?.name ?? "—"}
        </p>
      </div>

      {isLoading ? (
        <div className="surface-card overflow-hidden rounded-2xl p-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="flex items-center gap-3 rounded-xl px-3 py-3">
              <Shimmer className="size-9 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Shimmer className="h-3 w-1/3" />
                <Shimmer className="h-2.5 w-1/4" />
              </div>
              <Shimmer className="h-7 w-16 rounded-lg" />
            </div>
          ))}
        </div>
      ) : objects.length === 0 ? (
        <div className="surface-card rounded-2xl">
          <EmptyState
            icon={HardDrive}
            title="فایلی وجود ندارد"
            description="اولین فایل را با دکمه آپلود یا با کشیدن روی کادر بالا اضافه کنید."
          />
        </div>
      ) : (
        <div className="surface-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-sm">
              <thead>
                <tr className="border-b border-border/60 text-[10.5px] text-muted-foreground">
                  <th className="px-4 py-3 text-right font-medium">نام فایل</th>
                  <th className="px-4 py-3 text-right font-medium">نوع</th>
                  <th className="px-4 py-3 text-right font-medium">حجم</th>
                  <th className="px-4 py-3 text-right font-medium">زمان</th>
                  <th className="px-4 py-3 text-left font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {objects.map((object) => (
                  <tr key={object.id} className="group transition-colors hover:bg-accent/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-card/40 text-muted-foreground">
                          <FileIcon className="size-4" />
                        </span>
                        <span className="max-w-[240px] truncate text-[12.5px] font-medium" title={object.fileName}>
                          {object.fileName}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[10.5px] text-muted-foreground" dir="ltr">
                      {object.contentType}
                    </td>
                    <td className="numeric px-4 py-3 text-[11.5px]">{formatBytes(object.size)}</td>
                    <td className="px-4 py-3 text-[11px] text-muted-foreground">{timeAgo(object.createdAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="sm" className="h-7 gap-1 text-[11px]" asChild>
                          <a href={`/api/projects/${projectId}/storage/objects/${object.id}`} download={object.fileName}>
                            <Download className="size-3" />
                            دانلود
                          </a>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-destructive"
                          onClick={() => setDeletingObject(object)}
                          aria-label={`حذف ${object.fileName}`}
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deletingObject !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingObject(null);
        }}
        title={`حذف فایل «${deletingObject?.fileName ?? ""}»`}
        description="فایل از فضای ذخیره‌سازی حذف می‌شود و دیگر قابل دانلود نیست."
        confirmLabel="حذف فایل"
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "۰";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024))
  );
  return `${formatNumber(parseFloat((bytes / Math.pow(1024, index)).toFixed(2)))} ${units[index]}`;
}
