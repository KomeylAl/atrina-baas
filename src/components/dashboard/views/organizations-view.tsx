"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  Hash,
  Layers,
  Loader2,
  Plus,
  Search,
  Users,
  Pencil,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { PageHeader } from "@/components/dashboard/widgets/page-header";
import { CardSkeleton, EmptyState } from "@/components/dashboard/widgets/common";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type OrgWithProjects = {
  id: string;
  name: string;
  slug: string;
  status: string;
  role: string;
  createdAt: string;
  projects: Array<{ id: string; name: string; slug: string; status: string; createdAt: string }>;
};

const ROLE_LABELS: Record<string, string> = {
  owner: "مالک",
  admin: "مدیر",
  developer: "توسعه‌دهنده",
  billing: "مالی",
  viewer: "مشاهده‌گر",
  member: "عضو",
};

export function OrganizationsView() {
  const user = useAuth((s) => s.user);
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [editingOrg, setEditingOrg] = useState<OrgWithProjects | null>(null);
  const [editName, setEditName] = useState("");
  const [editSlug, setEditSlug] = useState("");
  const [savingOrg, setSavingOrg] = useState(false);
  const [deletingOrg, setDeletingOrg] = useState<OrgWithProjects | null>(null);

  const { data, isLoading } = useQuery<{ organizations: OrgWithProjects[] }>({
    queryKey: ["organizations", "list"],
    queryFn: async () => {
      const r = await fetch("/api/organizations");
      const json = await r.json();
      if (!r.ok) throw new Error(json.error?.message ?? "خطا");
      return { organizations: (json.data?.organizations ?? []) as OrgWithProjects[] };
    },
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
      const r = await fetch("/api/organizations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      });
      const json = await r.json();
      if (!r.ok) {
        toast.error(json.error?.message ?? "خطا در ساخت سازمان");
        return;
      }
      toast.success("سازمان ساخته شد 🎉");
      setCreateOpen(false);
      setNewName("");
      qc.invalidateQueries({ queryKey: ["organizations", "list"] });
      qc.invalidateQueries({ queryKey: ["dashboard", "overview"] });
      qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
      useAuth.getState().fetchUser();
    } finally {
      setCreating(false);
    }
  }

  function startEdit(org: OrgWithProjects) {
    setEditingOrg(org);
    setEditName(org.name);
    setEditSlug(org.slug);
  }

  async function handleSaveOrg() {
    if (!editingOrg) return;
    if (editName.trim().length < 2) {
      toast.error("نام سازمان باید حداقل ۲ کاراکتر باشد");
      return;
    }
    setSavingOrg(true);
    try {
      const response = await fetch(`/api/organizations/${editingOrg.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: editName.trim(), slug: editSlug.trim() || undefined }),
      });
      const json = await response.json();
      if (!response.ok) {
        toast.error(json.error?.message ?? "ذخیره سازمان ناموفق بود");
        return;
      }
      toast.success("اطلاعات سازمان ذخیره شد");
      setEditingOrg(null);
      qc.invalidateQueries({ queryKey: ["organizations", "list"] });
      qc.invalidateQueries({ queryKey: ["dashboard", "overview"] });
      qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
      useAuth.getState().fetchUser();
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleDeleteOrg() {
    if (!deletingOrg) return;
    const response = await fetch(`/api/organizations/${deletingOrg.id}`, {
      method: "DELETE",
    });
    const json = await response.json();
    if (!response.ok) {
      toast.error(json.error?.message ?? "حذف سازمان ناموفق بود");
      return;
    }
    toast.success("سازمان حذف شد");
    setDeletingOrg(null);
    qc.invalidateQueries({ queryKey: ["organizations", "list"] });
    qc.invalidateQueries({ queryKey: ["dashboard", "overview"] });
    qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
    useAuth.getState().fetchUser();
  }

  const orgs = data?.organizations ?? [];
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return orgs;
    return orgs.filter(
      (org) =>
        org.name.toLowerCase().includes(term) ||
        org.slug.toLowerCase().includes(term)
    );
  }, [orgs, search]);

  const totalProjects = orgs.reduce((sum, org) => sum + org.projects.length, 0);

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        eyebrow="Workspace"
        title="سازمان‌ها"
        description="فضاهای مشترک تیم شما. هر سازمان پروژه‌ها، اعضا و دسترسی‌های مستقل خود را دارد."
        icon={Building2}
        actions={
          <Button onClick={() => setCreateOpen(true)} className="gap-2">
            <Plus className="size-4" />
            سازمان جدید
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          { label: "سازمان‌ها", value: orgs.length, icon: Building2, tone: "text-primary" },
          { label: "پروژه‌ها", value: totalProjects, icon: Layers, tone: "text-info" },
          {
            label: "نقش شما",
            value: ROLE_LABELS[user?.memberships[0]?.role ?? ""] ?? "عضو",
            icon: Users,
            tone: "text-success",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/35 px-3.5 py-3"
          >
            <span className={`flex size-9 items-center justify-center rounded-lg bg-muted/50 ${item.tone}`}>
              <item.icon className="size-4" />
            </span>
            <div>
              <div className="text-[10.5px] text-muted-foreground">{item.label}</div>
              <div className="numeric text-lg font-bold leading-tight">
                {isLoading ? "—" : typeof item.value === "number" ? formatNumber(item.value) : item.value}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="جستجوی سازمان…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="ps-9"
            aria-label="جستجوی سازمان"
          />
        </div>
        <span className="hidden text-[11px] text-muted-foreground sm:block">
          {formatNumber(filtered.length)} سازمان
        </span>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <CardSkeleton key={index} lines={3} />
          ))}
        </div>
      ) : orgs.length === 0 ? (
        <div className="surface-card rounded-2xl">
          <EmptyState
            icon={Building2}
            title="هنوز سازمانی ندارید"
            description="برای همکاری تیمی، اولین سازمان خود را بسازید و پروژه‌ها را در آن سازمان‌دهی کنید."
            action={
              <Button onClick={() => setCreateOpen(true)} className="gap-2">
                <Plus className="size-4" />
                ساخت اولین سازمان
              </Button>
            }
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card rounded-2xl">
          <EmptyState
            icon={Search}
            title="سازمانی پیدا نشد"
            description="عبارت جستجو را تغییر دهید."
            action={
              <Button variant="outline" onClick={() => setSearch("")}>
                پاک کردن جستجو
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((org) => (
            <div
              key={org.id}
              className="surface-card surface-interactive relative flex flex-col overflow-hidden rounded-2xl"
            >
              <div
                className="pointer-events-none absolute -right-12 -top-16 size-40 rounded-full opacity-60 blur-3xl"
                style={{
                  background:
                    "radial-gradient(circle, oklch(0.64 0.23 296 / 0.22) 0%, transparent 70%)",
                }}
                aria-hidden
              />
              <div className="relative p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="brand-gradient flex size-12 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white shadow-[0_10px_24px_-12px_oklch(0.55_0.23_296/0.9)]">
                      {org.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-[15px] font-semibold tracking-tight">
                        {org.name}
                      </h3>
                      <div className="mt-1 flex items-center gap-1 font-mono text-[10.5px] text-muted-foreground" dir="ltr">
                        <Hash className="size-2.5" />
                        {org.slug}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <StatusBadge value={org.status} />
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`عملیات سازمان ${org.name}`}>
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-[185px]">
                        <DropdownMenuItem className="gap-2 text-[13px]" onClick={() => startEdit(org)}>
                          <Pencil className="size-3.5" />
                          ویرایش سازمان
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          className="gap-2 text-[13px]"
                          onClick={() => setDeletingOrg(org)}
                        >
                          <Trash2 className="size-3.5" />
                          حذف سازمان
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between rounded-xl border border-border/60 bg-card/35 px-3 py-2">
                  <span className="text-[11px] text-muted-foreground">نقش شما</span>
                  <StatusBadge value={org.role} />
                </div>

                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Layers className="size-3.5" />
                      {formatNumber(org.projects.length)} پروژه
                    </span>
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <CalendarDays className="size-3" />
                      {formatDateShort(org.createdAt)}
                    </span>
                  </div>
                  {org.projects.length > 0 ? (
                    <ul className="space-y-1">
                      {org.projects.slice(0, 3).map((project) => (
                        <li
                          key={project.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border/50 bg-card/30 px-2.5 py-1.5"
                        >
                          <span className="truncate text-[11.5px]">{project.name}</span>
                          <StatusBadge value={project.status} />
                        </li>
                      ))}
                      {org.projects.length > 3 ? (
                        <li className="px-1 pt-1 text-[10.5px] text-muted-foreground">
                          و {formatNumber(org.projects.length - 3)} پروژه دیگر…
                        </li>
                      ) : null}
                    </ul>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border/60 px-3 py-4 text-center text-[11px] text-muted-foreground">
                      هنوز پروژه‌ای در این سازمان ساخته نشده است.
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-auto border-t border-border/60 p-2">
                <Link
                  href={`/dashboard/projects?org=${org.id}`}
                  className="flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
                >
                  مشاهده پروژه‌های سازمان
                  <ArrowLeft className="size-3" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ساخت سازمان جدید</DialogTitle>
            <DialogDescription>
              یک سازمان برای همکاری تیمی روی پروژه‌ها بسازید. شما به‌عنوان مالک اضافه می‌شوید.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label htmlFor="org-name">نام سازمان</Label>
              <Input
                id="org-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="مثلاً: شرکت آترینا"
                className="mt-1.5"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreate();
                }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              انصراف
            </Button>
            <Button onClick={handleCreate} disabled={creating} className="gap-2">
              {creating && <Loader2 className="size-4 animate-spin" />}
              ساخت سازمان
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editingOrg !== null}
        onOpenChange={(open) => {
          if (!open) setEditingOrg(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ویرایش سازمان</DialogTitle>
            <DialogDescription>
              نام نمایشی و اسلاگ سازمان را تغییر دهید.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label htmlFor="edit-org-name">نام سازمان</Label>
              <Input
                id="edit-org-name"
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
                className="mt-1.5"
                autoFocus
              />
            </div>
            <div>
              <Label htmlFor="edit-org-slug">اسلاگ</Label>
              <Input
                id="edit-org-slug"
                value={editSlug}
                onChange={(event) => setEditSlug(event.target.value)}
                className="mt-1.5 font-mono"
                dir="ltr"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingOrg(null)}>
              انصراف
            </Button>
            <Button onClick={handleSaveOrg} disabled={savingOrg} className="gap-2">
              {savingOrg && <Loader2 className="size-4 animate-spin" />}
              ذخیره تغییرات
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deletingOrg !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingOrg(null);
        }}
        title={`حذف سازمان «${deletingOrg?.name ?? ""}»`}
        description="سازمان و پروژه‌های آن بایگانی می‌شوند و از دسترس خارج می‌شوند. این عمل فقط توسط مالک سازمان انجام می‌شود."
        confirmLabel="حذف سازمان"
        destructive
        onConfirm={handleDeleteOrg}
      />
    </div>
  );
}
