"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  Hash,
  KeyRound,
  Layers,
  LayoutGrid,
  Loader2,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/common/status-badge";
import { formatDateShort, formatNumber } from "@/lib/utils/format";
import { toast } from "sonner";
import { useAuth } from "@/stores/auth-store";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { View } from "@/lib/dashboard/routes";
import { PageHeader } from "@/components/dashboard/widgets/page-header";
import { CardSkeleton, EmptyState } from "@/components/dashboard/widgets/common";
import { cn } from "@/lib/utils";

type Project = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: string;
  createdAt: string;
  environments: Array<{ id: string; name: string; slug: string; type: string; status: string }>;
  credentialsCount: number;
};

const ENV_DOT: Record<string, string> = {
  development: "bg-info",
  staging: "bg-warning",
  production: "bg-success",
  custom: "bg-muted-foreground",
};

export function ProjectsView({
  activeOrgId,
  onNavigate,
}: {
  activeOrgId: string | null;
  onNavigate?: (v: View) => void;
}) {
  const user = useAuth((s) => s.user);
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const orgId = activeOrgId ?? user?.memberships[0]?.organization.id ?? null;

  const { data, isLoading } = useQuery<{ projects: Project[] }>({
    queryKey: ["projects", "list", orgId],
    queryFn: async () => {
      if (!orgId) return { projects: [] as Project[] };
      const r = await fetch(`/api/organizations/${orgId}/projects`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error?.message ?? "خطا در دریافت پروژه‌ها");
      return { projects: (json.data?.projects ?? []) as Project[] };
    },
    enabled: !!orgId,
    staleTime: 0,
    refetchOnMount: true,
    retry: 1,
  });

  async function handleCreate() {
    if (creating) return;
    if (newName.trim().length < 2) {
      toast.error("نام باید حداقل ۲ کاراکتر باشد");
      return;
    }
    setCreating(true);
    try {
      const r = await fetch(`/api/organizations/${orgId}/projects`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim() || undefined,
        }),
      });
      const json = await r.json();
      if (!r.ok) {
        toast.error(json.error?.message ?? "خطا در ساخت پروژه");
        return;
      }
      toast.success("پروژه ساخته شد 🎉");
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      qc.invalidateQueries({ queryKey: ["projects", "list", orgId] });
      qc.invalidateQueries({ queryKey: ["dashboard", "overview"] });
      qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
    } finally {
      setCreating(false);
    }
  }

  const projects = data?.projects ?? [];
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return projects.filter((project) => {
      const matchesTerm =
        !term ||
        project.name.toLowerCase().includes(term) ||
        project.slug.toLowerCase().includes(term) ||
        (project.description ?? "").toLowerCase().includes(term);
      const matchesStatus =
        statusFilter === "all" || project.status === statusFilter;
      return matchesTerm && matchesStatus;
    });
  }, [projects, search, statusFilter]);

  const stats = useMemo(
    () => ({
      total: projects.length,
      active: projects.filter((p) => p.status === "active").length,
      environments: projects.reduce((sum, p) => sum + p.environments.length, 0),
      credentials: projects.reduce((sum, p) => sum + p.credentialsCount, 0),
    }),
    [projects]
  );

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        eyebrow="Workspace"
        title="پروژه‌ها"
        description="هر پروژه نمایانگر یک اپلیکیشن یا سرویس است. محیط‌ها، کلیدها و داده‌ها درون پروژه ایزوله می‌شوند."
        icon={Layers}
        actions={
          <>
            <Button
              variant="outline"
              className="hidden gap-2 sm:inline-flex"
              onClick={() => setCreateOpen(true)}
              disabled={!orgId}
            >
              <Sparkles className="size-4" />
              شروع سریع
            </Button>
            <Button onClick={() => setCreateOpen(true)} className="gap-2" disabled={!orgId}>
              <Plus className="size-4" />
              پروژه جدید
            </Button>
          </>
        }
      />

      {!orgId ? (
        <div className="flex flex-col gap-3 rounded-xl border border-warning/25 bg-warning/8 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-[12px] text-foreground/90">
            برای ساخت پروژه، ابتدا باید عضو یا مالک یک سازمان باشید.
          </div>
          <Button
            size="sm"
            variant="outline"
            className="gap-2 border-warning/30"
            onClick={() => onNavigate?.({ name: "organizations" })}
          >
            <Building2 className="size-3.5" />
            رفتن به سازمان‌ها
          </Button>
        </div>
      ) : null}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "کل پروژه‌ها", value: stats.total, icon: Layers, tone: "text-primary" },
          { label: "پروژه فعال", value: stats.active, icon: Sparkles, tone: "text-success" },
          { label: "محیط‌ها", value: stats.environments, icon: LayoutGrid, tone: "text-info" },
          { label: "کلیدهای API", value: stats.credentials, icon: KeyRound, tone: "text-warning" },
        ].map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/35 px-3.5 py-3"
          >
            <span className={cn("flex size-9 items-center justify-center rounded-lg bg-muted/50", item.tone)}>
              <item.icon className="size-4" />
            </span>
            <div>
              <div className="text-[10.5px] text-muted-foreground">{item.label}</div>
              <div className="numeric text-lg font-bold leading-tight">
                {isLoading ? "—" : formatNumber(item.value)}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="جستجوی نام یا اسلاگ پروژه…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="ps-9"
            aria-label="جستجوی پروژه"
          />
        </div>
        <div className="flex items-center gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[140px] bg-card/45">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="active">فعال</SelectItem>
              <SelectItem value="archived">بایگانی</SelectItem>
              <SelectItem value="suspended">تعلیق‌شده</SelectItem>
            </SelectContent>
          </Select>
          <span className="hidden text-[11px] text-muted-foreground sm:block">
            {formatNumber(filtered.length)} نتیجه
          </span>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <CardSkeleton key={index} lines={2} />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="surface-card rounded-2xl">
          <EmptyState
            icon={Layers}
            title="هنوز پروژه‌ای نساخته‌اید"
            description="اولین پروژه را بسازید تا محیط‌های Development و Production به‌صورت خودکار ایجاد شوند."
            action={
              <Button onClick={() => setCreateOpen(true)} className="gap-2" disabled={!orgId}>
                <Plus className="size-4" />
                ساخت اولین پروژه
              </Button>
            }
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card rounded-2xl">
          <EmptyState
            icon={Search}
            title="نتیجه‌ای پیدا نشد"
            description="عبارت جستجو یا فیلتر وضعیت را تغییر دهید."
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                }}
              >
                پاک کردن فیلترها
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project) => (
            <button
              key={project.id}
              type="button"
              onClick={() =>
                onNavigate?.({ name: "project-detail", projectId: project.id })
              }
              className="surface-card surface-interactive group relative overflow-hidden rounded-2xl text-right"
            >
              <div className="brand-gradient h-[3px] w-full opacity-60 transition-opacity group-hover:opacity-100" />
              <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative flex size-11 shrink-0 items-center justify-center rounded-xl border border-info/20 bg-info/10 text-info">
                      <div className="absolute inset-0 rounded-xl bg-info/10 blur-lg" aria-hidden />
                      <Layers className="relative size-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-[15px] font-semibold tracking-tight transition-colors group-hover:text-primary">
                        {project.name}
                      </h3>
                      <div className="mt-1 flex items-center gap-1 font-mono text-[10.5px] text-muted-foreground" dir="ltr">
                        <Hash className="size-2.5" />
                        {project.slug}
                      </div>
                    </div>
                  </div>
                  <StatusBadge value={project.status} />
                </div>

                <p className="mt-3.5 line-clamp-2 min-h-[2.6rem] text-[12px] leading-relaxed text-muted-foreground">
                  {project.description ?? "بدون توضیحات — برای مستندسازی تیم، توضیح اضافه کنید."}
                </p>

                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  {project.environments.slice(0, 4).map((environment) => (
                    <span
                      key={environment.id}
                      className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-card/40 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                    >
                      <span
                        className={cn(
                          "size-1.5 rounded-full",
                          ENV_DOT[environment.type] ?? "bg-muted-foreground"
                        )}
                      />
                      {environment.name}
                    </span>
                  ))}
                  {project.environments.length > 4 ? (
                    <span className="rounded-md border border-border/60 bg-card/40 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      +{formatNumber(project.environments.length - 4)}
                    </span>
                  ) : null}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border/60 pt-3 text-[11px]">
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <LayoutGrid className="size-3.5" />
                    {formatNumber(project.environments.length)} محیط
                  </div>
                  <div className="flex items-center justify-end gap-1.5 text-muted-foreground">
                    <KeyRound className="size-3.5" />
                    {formatNumber(project.credentialsCount)} کلید
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                    <CalendarDays className="size-3" />
                    {formatDateShort(project.createdAt)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary opacity-80 transition-all group-hover:gap-1.5 group-hover:opacity-100">
                    مشاهده جزئیات
                    <ArrowLeft className="size-3" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ساخت پروژه جدید</DialogTitle>
            <DialogDescription>
              پروژه‌ها به‌صورت خودکار با محیط‌های Development و Production شروع می‌شوند.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="p-name">نام پروژه</Label>
              <Input
                id="p-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="مثلاً: اپ موبایل آترینا"
                className="mt-1.5"
                autoFocus
                onKeyDown={(event) => {
                  if (event.key === "Enter") handleCreate();
                }}
              />
            </div>
            <div>
              <Label htmlFor="p-desc">توضیحات (اختیاری)</Label>
              <Textarea
                id="p-desc"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="این پروژه برای چه تیمی است و چه هدفی دارد؟"
                className="mt-1.5 resize-none"
                rows={3}
              />
            </div>
            <div className="rounded-xl border border-border/60 bg-surface-1/50 p-3">
              <div className="text-[10.5px] font-medium text-muted-foreground">
                محیط‌های پیش‌فرض
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-info/25 bg-info/10 px-2 py-1 text-info">
                  <span className="size-1.5 rounded-full bg-info" />
                  Development
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-success/25 bg-success/10 px-2 py-1 text-success">
                  <span className="size-1.5 rounded-full bg-success" />
                  Production
                </span>
                <span className="text-muted-foreground">به‌صورت خودکار ساخته می‌شوند.</span>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              انصراف
            </Button>
            <Button onClick={handleCreate} disabled={creating} className="gap-2">
              {creating && <Loader2 className="size-4 animate-spin" />}
              ساخت پروژه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
