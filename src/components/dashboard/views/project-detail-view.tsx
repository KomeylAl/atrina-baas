"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Plus,
  Loader2,
  KeyRound,
  Layers,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  Globe,
  Hash,
  Activity,
  ShieldCheck,
  Calendar,
  RotateCw,
  Trash2,
  Copy,
  Eye,
  EyeOff,
  AlertTriangle,
  Check,
  X,
  Pencil,
  MoreHorizontal,
  Archive,
  Users,
  Database,
  CreditCard,
  HardDrive,
  Bell,
  Webhook,
  Gauge,
  Code2,
  Sparkles,
  CalendarClock,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/common/status-badge";
import { formatNumber, formatDateShort, timeAgo } from "@/lib/utils/format";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toPersianDigits } from "@/lib/utils/format";
import { CopyButton } from "@/components/common/copy-button";
import { EmptyState, Shimmer } from "@/components/dashboard/widgets/common";
import { UsageAreaChart } from "@/components/dashboard/widgets/usage-area-chart";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useAuth } from "@/stores/auth-store";
import { UsersSection } from "@/components/dashboard/sections/users-section";
import { DataSection } from "@/components/dashboard/sections/data-section";
import { BillingSection } from "@/components/dashboard/sections/billing-section";
import { StorageSection } from "@/components/dashboard/sections/storage-section";
import { NotificationsSection } from "@/components/dashboard/sections/notifications-section";
import { WebhooksSection } from "@/components/dashboard/sections/webhooks-section";
import { QuotasSection } from "@/components/dashboard/sections/quotas-section";
import { ApiReferenceSection } from "@/components/dashboard/sections/api-reference-section";

type ProjectDetail = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: string;
  createdAt: string;
  environments: Array<{
    id: string;
    name: string;
    slug: string;
    type: string;
    status: string;
    _count: { credentials: number };
  }>;
  _count: { auditLogs: number };
};

type Credential = {
  id: string;
  name: string;
  keyPrefix: string;
  kind: string;
  scopes: string | null;
  status: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  revokedAt: string | null;
};

type AuditLogItem = {
  id: string;
  action: string;
  actorType: string;
  actor: { id: string; email: string; displayName: string | null } | null;
  resourceType: string | null;
  resourceId: string | null;
  metadata: string | null;
  ipAddress: string | null;
  createdAt: string;
};

export function ProjectDetailView({
  projectId,
  envId,
  tab = "overview",
  onTabChange,
  onEnvChange,
}: {
  projectId: string;
  envId?: string;
  tab?: string;
  onTabChange?: (tab: string) => void;
  onEnvChange?: (envId: string) => void;
}) {
  const user = useAuth((s) => s.user);
  const qc = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectsHref = searchParams.get("org")
    ? `/dashboard/projects?org=${searchParams.get("org")}`
    : "/dashboard/projects";
  const [activeTab, setActiveTab] = useState(tab);
  const [createEnvOpen, setCreateEnvOpen] = useState(false);
  const [newEnvName, setNewEnvName] = useState("");
  const [newEnvType, setNewEnvType] = useState<"development" | "staging" | "production" | "custom">("custom");
  const [creatingEnv, setCreatingEnv] = useState(false);
  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
  const [editingEnv, setEditingEnv] = useState<ProjectDetail["environments"][number] | null>(null);
  const [deletingEnv, setDeletingEnv] = useState<ProjectDetail["environments"][number] | null>(null);
  const [editingCredential, setEditingCredential] = useState<Credential | null>(null);

  const [selectedEnvId, setSelectedEnvId] = useState<string | null>(envId ?? null);
  const tabsStripRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const strip = tabsStripRef.current;
    if (!strip) return;
    const activeTabEl = strip.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
    activeTabEl?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [activeTab]);

  // Keep tab and environment in sync with the URL-derived props (adjust state
  // during render rather than in an effect).
  if (tab !== activeTab) setActiveTab(tab);
  if (envId && envId !== selectedEnvId) setSelectedEnvId(envId);

  const { data: projectData, isLoading: projectLoading } = useQuery<{ project: ProjectDetail }>({
    queryKey: ["project", projectId],
    queryFn: async () => {
      const r = await fetch(`/api/projects/${projectId}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error?.message ?? "خطا در دریافت پروژه");
      return { project: json.data.project as ProjectDetail };
    },
    staleTime: 0,
    refetchOnMount: true,
    retry: 1,
  });

  // Auto-select first env if none chosen (after data loads)
  const project = projectData?.project;
  const firstEnvId = project?.environments?.[0]?.id ?? null;
  useEffect(() => {
    if (firstEnvId && !selectedEnvId && !envId) {
      requestAnimationFrame(() => {
        setSelectedEnvId(firstEnvId);
        onEnvChange?.(firstEnvId);
      });
    }
  }, [firstEnvId, selectedEnvId, envId, onEnvChange]);

  const { data: credentialsData, isLoading: credentialsLoading } = useQuery<{ credentials: Credential[] }>({
    queryKey: ["env-credentials", selectedEnvId],
    queryFn: async () => {
      if (!selectedEnvId) return { credentials: [] as Credential[] };
      const r = await fetch(`/api/environments/${selectedEnvId}/credentials`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error?.message ?? "خطا");
      return { credentials: (json.data?.credentials ?? []) as Credential[] };
    },
    enabled: !!selectedEnvId,
    staleTime: 0,
    refetchOnMount: true,
    retry: 1,
  });

  const { data: auditData } = useQuery<{ logs: AuditLogItem[] }>({
    queryKey: ["project-audit", projectId],
    queryFn: async () => {
      const r = await fetch(`/api/projects/${projectId}/audit-logs`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error?.message ?? "خطا");
      return { logs: (json.data?.logs ?? []) as AuditLogItem[] };
    },
    staleTime: 0,
    refetchOnMount: true,
    retry: 1,
  });

  const { data: usageData } = useQuery({
    queryKey: ["project-usage", projectId],
    queryFn: async () => {
      const r = await fetch(`/api/projects/${projectId}/usage`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error?.message ?? "خطا");
      return json.data;
    },
    staleTime: 0,
    refetchOnMount: true,
    retry: 1,
  });

  const usageChart = useMemo<Array<{ label: string; value: number }>>(() => {
    const byDay =
      (usageData as { byDay?: Record<string, Record<string, number>> } | undefined)?.byDay ??
      {};
    return Object.entries(byDay)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, metrics]) => {
        const parsed = new Date(`${date}T00:00:00`);
        return {
          label: new Intl.DateTimeFormat("fa-IR", { month: "short", day: "numeric" }).format(parsed),
          value: Object.values(metrics).reduce((sum, value) => sum + value, 0),
        };
      });
  }, [usageData]);

  async function handleCreateEnv() {
    if (creatingEnv) return;
    if (newEnvName.trim().length < 2) {
      toast.error("نام باید حداقل ۲ کاراکتر باشد");
      return;
    }
    setCreatingEnv(true);
    try {
      const r = await fetch(`/api/projects/${projectId}/environments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: newEnvName.trim(), type: newEnvType }),
      });
      const json = await r.json();
      if (!r.ok) {
        toast.error(json.error?.message ?? "خطا");
        return;
      }
      toast.success("محیط ساخته شد");
      setCreateEnvOpen(false);
      setNewEnvName("");
      qc.invalidateQueries({ queryKey: ["project", projectId] });
    } finally {
      setCreatingEnv(false);
    }
  }

  async function handleDeleteProject() {
    const response = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
    const json = await response.json();
    if (!response.ok) {
      toast.error(json.error?.message ?? "حذف پروژه ناموفق بود");
      return;
    }
    toast.success("پروژه بایگانی شد");
    qc.invalidateQueries({ queryKey: ["projects", "list"] });
    qc.invalidateQueries({ queryKey: ["dashboard", "overview"] });
    qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
    router.push(projectsHref);
  }

  async function handleDeleteEnv() {
    if (!deletingEnv) return;
    const response = await fetch(
      `/api/projects/${projectId}/environments/${deletingEnv.id}`,
      { method: "DELETE" }
    );
    const json = await response.json();
    if (!response.ok) {
      toast.error(json.error?.message ?? "حذف محیط ناموفق بود");
      return;
    }
    toast.success("محیط حذف شد");
    const remaining = project?.environments.find((env) => env.id !== deletingEnv.id);
    if (selectedEnvId === deletingEnv.id && remaining) {
      setSelectedEnvId(remaining.id);
      onEnvChange?.(remaining.id);
    }
    qc.invalidateQueries({ queryKey: ["project", projectId] });
    qc.invalidateQueries({ queryKey: ["dashboard", "overview"] });
    qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
    setDeletingEnv(null);
  }

  if (projectLoading) {
    return (
      <div className="mx-auto w-full max-w-[1320px] space-y-5 p-4 sm:p-6 lg:p-8">
        <Shimmer className="h-52 w-full rounded-2xl" />
        <Shimmer className="h-12 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Shimmer key={index} className="h-36 w-full rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }
  if (!project) {
    return (
      <div className="mx-auto w-full max-w-[1320px] p-4 sm:p-6 lg:p-8">
        <div className="surface-card rounded-2xl">
          <EmptyState
            icon={Layers}
            title="پروژه پیدا نشد"
            description="ممکن است پروژه حذف شده باشد یا دسترسی شما به آن تغییر کرده باشد."
            action={
              <Button asChild variant="outline" className="gap-2">
                <Link href={projectsHref}>
                  <ArrowRight className="size-4" />
                  بازگشت به پروژه‌ها
                </Link>
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const totalKeys = project.environments.reduce(
    (sum, environment) => sum + environment._count.credentials,
    0
  );
  const totalUsage = usageData?.totalEvents ?? 0;

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-5 p-4 sm:p-6 lg:p-8">
      {/* Project header */}
      <div className="surface-card relative overflow-hidden rounded-2xl">
        <div className="pointer-events-none absolute inset-0 grid-bg grid-mask opacity-60" aria-hidden />
        <div
          className="pointer-events-none absolute -left-20 -top-24 size-72 rounded-full opacity-60 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, oklch(0.64 0.16 225 / 0.28) 0%, transparent 70%)",
          }}
          aria-hidden
        />
        <div className="relative p-5 sm:p-6">
          <div className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
            <Link
              href={projectsHref}
              className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
            >
              <ArrowRight className="size-3" />
              پروژه‌ها
            </Link>
            <ChevronLeft className="size-3 opacity-50" />
            <span className="truncate text-foreground">{project.name}</span>
          </div>

          <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div className="flex min-w-0 items-start gap-3.5">
              <div className="relative flex size-14 shrink-0 items-center justify-center rounded-2xl border border-info/25 bg-info/10 text-info">
                <div className="absolute inset-0 rounded-2xl bg-info/10 blur-xl" aria-hidden />
                <Layers className="relative size-6" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-xl font-bold tracking-tight sm:text-2xl">
                    {project.name}
                  </h1>
                  <StatusBadge value={project.status} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1 font-mono" dir="ltr">
                    <Hash className="size-3" />
                    {project.slug}
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar className="size-3" />
                    ساخته‌شده در {formatDateShort(project.createdAt)}
                  </span>
                </div>
                {project.description ? (
                  <p className="mt-2.5 max-w-2xl text-[12.5px] leading-relaxed text-muted-foreground">
                    {project.description}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 md:shrink-0">
              <Button variant="outline" className="gap-2" onClick={() => setCreateEnvOpen(true)}>
                <Plus className="size-4" />
                محیط جدید
              </Button>
              <Button
                className="gap-2"
                onClick={() => {
                  setActiveTab("credentials");
                  onTabChange?.("credentials");
                }}
              >
                <KeyRound className="size-4" />
                صدور کلید
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="عملیات پروژه">
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[190px]">
                  <DropdownMenuItem
                    onClick={() => setEditProjectOpen(true)}
                    className="gap-2 text-[13px]"
                  >
                    <Pencil className="size-3.5" />
                    ویرایش پروژه
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setDeleteProjectOpen(true)}
                    className="gap-2 text-[13px]"
                  >
                    <Archive className="size-3.5" />
                    حذف / بایگانی پروژه
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 border-t border-border/60 pt-4 sm:grid-cols-4">
            {[
              { label: "محیط‌ها", value: project.environments.length, icon: Globe, tone: "text-primary" },
              { label: "کلیدهای API", value: totalKeys, icon: KeyRound, tone: "text-warning" },
              { label: "رویدادهای ممیزی", value: project._count.auditLogs, icon: ShieldCheck, tone: "text-success" },
              { label: "رویدادهای استفاده", value: totalUsage, icon: TrendingUp, tone: "text-info" },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center gap-2.5 rounded-xl border border-border/50 bg-card/30 px-3 py-2.5"
              >
                <span className={cn("flex size-8 items-center justify-center rounded-lg bg-muted/50", item.tone)}>
                  <item.icon className="size-4" />
                </span>
                <div>
                  <div className="text-[10px] text-muted-foreground">{item.label}</div>
                  <div className="numeric text-base font-bold leading-tight">
                    {formatNumber(item.value)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(next) => { setActiveTab(next); onTabChange?.(next); }}>
        <div className="sticky top-0 z-20 -mx-1 rounded-xl border border-border/60 bg-background/80 px-1 py-1 backdrop-blur-xl">
          <div ref={tabsStripRef} className="relative overflow-x-auto scrollbar-none">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-l from-transparent to-background/90" aria-hidden />
            <TabsList className="h-auto min-w-max flex-nowrap border-transparent bg-transparent p-0.5">
              <TabsTrigger value="overview" className="gap-1.5">
                <Layers className="size-3.5" />
                محیط‌ها
              </TabsTrigger>
              <TabsTrigger value="credentials" className="gap-1.5">
                <KeyRound className="size-3.5" />
                کلیدها
              </TabsTrigger>
              <TabsTrigger value="users" className="gap-1.5">
                <Users className="size-3.5" />
                کاربران
              </TabsTrigger>
              <TabsTrigger value="data" className="gap-1.5">
                <Database className="size-3.5" />
                داده
              </TabsTrigger>
              <TabsTrigger value="billing" className="gap-1.5">
                <CreditCard className="size-3.5" />
                صورتحساب
              </TabsTrigger>
              <TabsTrigger value="storage" className="gap-1.5">
                <HardDrive className="size-3.5" />
                ذخیره‌سازی
              </TabsTrigger>
              <TabsTrigger value="notifications" className="gap-1.5">
                <Bell className="size-3.5" />
                نوتیفیکیشن
              </TabsTrigger>
              <TabsTrigger value="webhooks" className="gap-1.5">
                <Webhook className="size-3.5" />
                وب‌هوک
              </TabsTrigger>
              <TabsTrigger value="quotas" className="gap-1.5">
                <Gauge className="size-3.5" />
                سهمیه
              </TabsTrigger>
              <TabsTrigger value="api-reference" className="gap-1.5">
                <Code2 className="size-3.5" />
                مرجع API
              </TabsTrigger>
              <TabsTrigger value="audit" className="gap-1.5">
                <ShieldCheck className="size-3.5" />
                ممیزی
              </TabsTrigger>
              <TabsTrigger value="usage" className="gap-1.5">
                <Activity className="size-3.5" />
                استفاده
              </TabsTrigger>
            </TabsList>
          </div>
        </div>

        {/* Environments tab */}
        <TabsContent value="overview" className="mt-4 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">محیط‌ها</h3>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                تنظیمات، کلیدها و داده‌ها بین محیط‌ها کاملاً ایزوله هستند.
              </p>
            </div>
            <Button onClick={() => setCreateEnvOpen(true)} size="sm" className="gap-2">
              <Plus className="size-4" />
              محیط جدید
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {project.environments.map((env) => {
              const selected = selectedEnvId === env.id;
              const tone =
                env.type === "production"
                  ? "border-success/20 bg-success/10 text-success"
                  : env.type === "staging"
                    ? "border-warning/20 bg-warning/10 text-warning"
                    : env.type === "development"
                      ? "border-info/20 bg-info/10 text-info"
                      : "border-primary/20 bg-primary/10 text-primary";
              return (
                <div
                  key={env.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selected}
                  onClick={() => {
                    setSelectedEnvId(env.id);
                    onEnvChange?.(env.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedEnvId(env.id);
                      onEnvChange?.(env.id);
                    }
                  }}
                  className={cn(
                    "surface-card surface-interactive group relative cursor-pointer overflow-hidden rounded-2xl p-4 text-right outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    selected && "border-primary/45 ring-1 ring-primary/25"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={cn(
                          "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                          tone
                        )}
                      >
                        <Globe className="size-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-semibold">{env.name}</div>
                        <div className="mt-0.5 flex items-center gap-1 font-mono text-[10px] text-muted-foreground" dir="ltr">
                          <Hash className="size-2.5" />
                          {env.slug}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <StatusBadge value={env.type} />
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`عملیات محیط ${env.name}`}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <MoreHorizontal className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-[180px]">
                          <DropdownMenuItem
                            className="gap-2 text-[13px]"
                            onClick={(event) => {
                              event.stopPropagation();
                              setEditingEnv(env);
                            }}
                          >
                            <Pencil className="size-3.5" />
                            ویرایش محیط
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            className="gap-2 text-[13px]"
                            onClick={(event) => {
                              event.stopPropagation();
                              setDeletingEnv(env);
                            }}
                          >
                            <Trash2 className="size-3.5" />
                            حذف محیط
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3">
                    <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <KeyRound className="size-3.5" />
                      {formatNumber(env._count.credentials)} کلید فعال
                    </span>
                    <span className="flex items-center gap-2">
                      <StatusBadge value={env.status} />
                      {selected ? (
                        <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                          <Check className="size-3" />
                        </span>
                      ) : (
                        <span className="text-[10px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
                          انتخاب
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="surface-card rounded-2xl p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Sparkles className="size-4" />
                </span>
                <div>
                  <div className="text-[12.5px] font-semibold">محیط انتخابی: {project.environments.find((env) => env.id === selectedEnvId)?.name ?? "—"}</div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    برای مشاهده و مدیریت کلیدهای این محیط، وارد تب کلیدها شوید.
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => {
                  setActiveTab("credentials");
                  onTabChange?.("credentials");
                }}
              >
                مدیریت کلیدها
                <ArrowLeft className="size-3.5" />
              </Button>
            </div>
          </div>
        </TabsContent>

        {/* Credentials tab */}
        <TabsContent value="credentials" className="mt-4 space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">کلیدهای API محیط</h3>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                کلیدها فقط یک بار در زمان ساخت نمایش داده می‌شوند. برای امنیت بیشتر، کلیدها را دوره‌ای چرخش دهید.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Select
                value={selectedEnvId ?? undefined}
                onValueChange={(v) => { setSelectedEnvId(v); onEnvChange?.(v); }}
              >
                <SelectTrigger className="w-44 bg-card/45">
                  <SelectValue placeholder="انتخاب محیط" />
                </SelectTrigger>
                <SelectContent>
                  {project.environments.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <CreateCredentialDialog
                projectId={projectId}
                envId={selectedEnvId}
                disabled={!selectedEnvId}
                onCreated={() => {
                  qc.invalidateQueries({ queryKey: ["env-credentials", selectedEnvId] });
                  qc.invalidateQueries({ queryKey: ["project", projectId] });
                  qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
                }}
              />
            </div>
          </div>

          {credentialsLoading ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {Array.from({ length: 2 }).map((_, index) => (
                <div key={index} className="surface-card rounded-2xl p-4">
                  <div className="flex items-center gap-3">
                    <Shimmer className="size-9 rounded-lg" />
                    <div className="flex-1 space-y-2">
                      <Shimmer className="h-3 w-1/3" />
                      <Shimmer className="h-2.5 w-1/4" />
                    </div>
                  </div>
                  <Shimmer className="mt-4 h-20 w-full rounded-xl" />
                </div>
              ))}
            </div>
          ) : !selectedEnvId ? (
            <div className="surface-card rounded-2xl">
              <EmptyState
                icon={Globe}
                title="یک محیط انتخاب کنید"
                description="برای مشاهده و مدیریت کلیدها، محیط موردنظر را از منوی بالا انتخاب کنید."
              />
            </div>
          ) : (credentialsData?.credentials ?? []).length === 0 ? (
            <div className="surface-card rounded-2xl">
              <EmptyState
                icon={KeyRound}
                title="هیچ کلیدی صادر نشده"
                description="برای اتصال اپلیکیشن به داده‌ها، اولین کلید API این محیط را صادر کنید."
                action={
                  <CreateCredentialDialog
                    projectId={projectId}
                    envId={selectedEnvId}
                    onCreated={() => {
                      qc.invalidateQueries({ queryKey: ["env-credentials", selectedEnvId] });
                      qc.invalidateQueries({ queryKey: ["project", projectId] });
                      qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
                    }}
                  />
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(credentialsData?.credentials ?? []).map((c) => {
                const expiring =
                  c.expiresAt &&
                  new Date(c.expiresAt).getTime() - Date.now() < 7 * 24 * 3600 * 1000;
                return (
                  <div key={c.id} className="surface-card rounded-2xl p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-lg border",
                            c.kind === "publishable"
                              ? "border-info/20 bg-info/10 text-info"
                              : c.kind === "server_secret"
                                ? "border-warning/20 bg-warning/10 text-warning"
                                : "border-destructive/20 bg-destructive/10 text-destructive"
                          )}
                        >
                          <KeyRound className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-semibold">{c.name}</div>
                          <div className="mt-0.5 flex items-center gap-1">
                            <span className="truncate font-mono text-[10px] text-muted-foreground" dir="ltr">
                              {c.keyPrefix}…
                            </span>
                            <CopyButton
                              value={c.keyPrefix}
                              successMessage="پیشوند کلید کپی شد"
                              className="size-5"
                            />
                          </div>
                        </div>
                      </div>
                      <StatusBadge value={c.status} />
                    </div>

                    <div className="mt-3.5 grid grid-cols-2 gap-2.5 rounded-xl border border-border/50 bg-surface-1/40 p-3 text-[11px]">
                      <div>
                        <div className="text-[10px] text-muted-foreground">نوع</div>
                        <div className="mt-1">
                          <StatusBadge value={c.kind} />
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground">آخرین استفاده</div>
                        <div className="mt-1 text-[11.5px]">
                          {c.lastUsedAt ? timeAgo(c.lastUsedAt) : "هرگز"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground">انقضا</div>
                        <div
                          className={cn(
                            "mt-1 flex items-center gap-1 text-[11.5px]",
                            expiring ? "font-medium text-warning" : undefined
                          )}
                        >
                          {c.expiresAt ? (
                            <>
                              <CalendarClock className="size-3" />
                              {formatDateShort(c.expiresAt)}
                            </>
                          ) : (
                            "بدون انقضا"
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground">تاریخ ساخت</div>
                        <div className="mt-1 text-[11.5px]">{formatDateShort(c.createdAt)}</div>
                      </div>
                    </div>

                    {c.status === "active" && (
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                        <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          <ShieldCheck className="size-3 text-success" />
                          فعال و قابل استفاده
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 gap-1 text-[11px]"
                            onClick={() => setEditingCredential(c)}
                          >
                            <Pencil className="size-3" />
                            ویرایش
                          </Button>
                          <RotateButton credId={c.id} credName={c.name} projectId={projectId} onDone={() => {
                            qc.invalidateQueries({ queryKey: ["env-credentials", selectedEnvId] });
                            qc.invalidateQueries({ queryKey: ["project", projectId] });
                            qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
                          }} />
                          <RevokeButton credId={c.id} credName={c.name} onDone={() => {
                            qc.invalidateQueries({ queryKey: ["env-credentials", selectedEnvId] });
                            qc.invalidateQueries({ queryKey: ["project", projectId] });
                            qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
                          }} />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* Users tab */}
        <TabsContent value="users" className="space-y-4 mt-4">
          <UsersSection projectId={projectId} environments={project.environments} />
        </TabsContent>

        {/* Data tab */}
        <TabsContent value="data" className="space-y-4 mt-4">
          <DataSection projectId={projectId} environments={project.environments} />
        </TabsContent>

        {/* Billing tab */}
        <TabsContent value="billing" className="space-y-4 mt-4">
          <BillingSection projectId={projectId} environments={project.environments} />
        </TabsContent>

        {/* Storage tab */}
        <TabsContent value="storage" className="space-y-4 mt-4">
          <StorageSection projectId={projectId} environments={project.environments} />
        </TabsContent>

        {/* Notifications tab */}
        <TabsContent value="notifications" className="space-y-4 mt-4">
          <NotificationsSection projectId={projectId} environments={project.environments} />
        </TabsContent>

        {/* Webhooks tab */}
        <TabsContent value="webhooks" className="space-y-4 mt-4">
          <WebhooksSection projectId={projectId} environments={project.environments} />
        </TabsContent>

        {/* Quotas tab */}
        <TabsContent value="quotas" className="space-y-4 mt-4">
          <QuotasSection projectId={projectId} environments={project.environments} />
        </TabsContent>

        {/* API Reference tab */}
        <TabsContent value="api-reference" className="space-y-4 mt-4">
          <ApiReferenceSection projectId={projectId} />
        </TabsContent>

        {/* Audit tab */}
        <TabsContent value="audit" className="mt-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">رویدادهای این پروژه</h3>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                عملیات حساس مرتبط با این پروژه و محیط‌های آن
              </p>
            </div>
            <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[10px] text-muted-foreground">
              {formatNumber((auditData?.logs ?? []).length)} رویداد
            </span>
          </div>
          <div className="surface-card overflow-hidden rounded-2xl">
            {(auditData?.logs ?? []).length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title="هنوز رویدادی ثبت نشده"
                description="عملیات حساس این پروژه پس از انجام، به‌صورت خودکار در این بخش ثبت می‌شوند."
              />
            ) : (
              <ul className="max-h-[60vh] divide-y divide-border/50 overflow-y-auto">
                {(auditData?.logs ?? []).map((log) => (
                  <li key={log.id} className="flex items-start justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-accent/30">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
                        <ShieldCheck className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[11px] text-foreground" dir="ltr">
                          {log.action}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-muted-foreground">
                          <span dir="ltr">{log.actor?.email ?? "system"}</span>
                          {log.resourceType ? (
                            <>
                              <span className="size-0.5 rounded-full bg-muted-foreground/60" />
                              <span>{log.resourceType}</span>
                            </>
                          ) : null}
                          <span className="size-0.5 rounded-full bg-muted-foreground/60" />
                          <span>{formatDateShort(log.createdAt)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-[10.5px] text-muted-foreground">{timeAgo(log.createdAt)}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </TabsContent>

        {/* Usage tab */}
        <TabsContent value="usage" className="mt-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">آمار استفاده (۳۰ روز اخیر)</h3>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                ترافیک ثبت‌شده و تفکیک متریک‌های این پروژه
              </p>
            </div>
            <span className="rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[10.5px] font-medium text-primary">
              {formatNumber(usageData?.totalEvents ?? 0)} رویداد
            </span>
          </div>

          <div className="surface-card rounded-2xl p-5">
            <UsageAreaChart
              data={usageChart}
              height={280}
              emptyLabel="هنوز داده‌ای برای این پروژه ثبت نشده است."
            />
          </div>

          {usageData?.byMetric && Object.keys(usageData.byMetric).length > 0 ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {Object.entries(usageData.byMetric).map(([metric, total]) => (
                <div key={metric} className="surface-card rounded-xl p-4">
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <Activity className="size-3 text-primary" />
                    <span className="truncate font-mono" dir="ltr">{metric}</span>
                  </div>
                  <div className="numeric mt-2 text-2xl font-bold">{formatNumber(total as number)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="surface-card rounded-2xl">
              <EmptyState
                icon={Activity}
                title="هنوز داده‌ی استفاده‌ای ثبت نشده"
                description="پس از اولین فراخوانی API، متریک‌های این پروژه در این بخش نمایش داده می‌شوند."
              />
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Create env dialog */}
      <Dialog open={createEnvOpen} onOpenChange={setCreateEnvOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ساخت محیط جدید</DialogTitle>
            <DialogDescription>
              محیط‌ها برای ایزوله کردن تنظیمات و داده‌ها بین مراحل توسعه، پیش‌تولید و تولید استفاده می‌شوند.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label htmlFor="env-name">نام محیط</Label>
              <Input
                id="env-name"
                value={newEnvName}
                onChange={(e) => setNewEnvName(e.target.value)}
                placeholder="مثلاً: Staging"
                className="mt-1.5 bg-card/40"
                autoFocus
              />
            </div>
            <div>
              <Label>نوع محیط</Label>
              <Select value={newEnvType} onValueChange={(v: typeof newEnvType) => setNewEnvType(v)}>
                <SelectTrigger className="mt-1.5 bg-card/40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="development">توسعه</SelectItem>
                  <SelectItem value="staging">پیش‌تولید</SelectItem>
                  <SelectItem value="production">تولید</SelectItem>
                  <SelectItem value="custom">سفارشی</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateEnvOpen(false)}>انصراف</Button>
            <Button onClick={handleCreateEnv} disabled={creatingEnv} className="gap-2">
              {creatingEnv && <Loader2 className="size-4 animate-spin" />}
              ساخت محیط
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {editProjectOpen ? (
        <EditProjectDialog
          project={project}
          open
          onOpenChange={setEditProjectOpen}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["project", projectId] });
            qc.invalidateQueries({ queryKey: ["projects", "list"] });
            qc.invalidateQueries({ queryKey: ["dashboard", "overview"] });
            qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleteProjectOpen}
        onOpenChange={setDeleteProjectOpen}
        title={`حذف پروژه «${project.name}»`}
        description="پروژه بایگانی می‌شود و از دسترس داشبورد و API خارج می‌شود. داده‌های مرتبط حذف نمی‌شوند و برای بازگردانی باید با پشتیبانی تماس بگیرید."
        confirmLabel="حذف پروژه"
        destructive
        onConfirm={handleDeleteProject}
      />

      {editingEnv ? (
        <EditEnvironmentDialog
          key={editingEnv.id}
          projectId={projectId}
          environment={editingEnv}
          open
          onOpenChange={(open) => {
            if (!open) setEditingEnv(null);
          }}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["project", projectId] });
            qc.invalidateQueries({ queryKey: ["dashboard", "overview"] });
            qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deletingEnv !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingEnv(null);
        }}
        title={`حذف محیط «${deletingEnv?.name ?? ""}»`}
        description="با حذف محیط، کلیدها، جدول‌های داده، فایل‌ها و تنظیمات متصل به آن حذف می‌شوند. این عمل قابل بازگشت نیست."
        confirmLabel="حذف محیط"
        destructive
        onConfirm={handleDeleteEnv}
      />

      {editingCredential ? (
        <EditCredentialDialog
          key={editingCredential.id}
          credential={editingCredential}
          open
          onOpenChange={(open) => {
            if (!open) setEditingCredential(null);
          }}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["env-credentials", selectedEnvId] });
            qc.invalidateQueries({ queryKey: ["dashboard", "insights"] });
          }}
        />
      ) : null}
    </div>
  );
}

function EditProjectDialog({
  project,
  open,
  onOpenChange,
  onSaved,
}: {
  project: ProjectDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(project.name);
  const [slug, setSlug] = useState(project.slug);
  const [description, setDescription] = useState(project.description ?? "");
  const [status, setStatus] = useState(project.status);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (saving) return;
    if (name.trim().length < 2) {
      toast.error("نام پروژه باید حداقل ۲ کاراکتر باشد");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim() || undefined,
          description: description.trim() || null,
          status,
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        toast.error(json.error?.message ?? "ذخیره تغییرات ناموفق بود");
        return;
      }
      toast.success("اطلاعات پروژه ذخیره شد");
      onOpenChange(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ویرایش پروژه</DialogTitle>
          <DialogDescription>
            نام، اسلاگ، توضیحات و وضعیت پروژه را تغییر دهید.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="edit-project-name">نام پروژه</Label>
              <Input
                id="edit-project-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="mt-1.5"
                autoFocus
              />
            </div>
            <div>
              <Label htmlFor="edit-project-slug">اسلاگ</Label>
              <Input
                id="edit-project-slug"
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                className="mt-1.5 font-mono"
                dir="ltr"
              />
            </div>
          </div>
          <div>
            <Label htmlFor="edit-project-description">توضیحات</Label>
            <Textarea
              id="edit-project-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="mt-1.5 resize-none"
              rows={3}
            />
          </div>
          <div>
            <Label>وضعیت</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">فعال</SelectItem>
                <SelectItem value="suspended">تعلیق‌شده</SelectItem>
                <SelectItem value="archived">بایگانی</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            انصراف
          </Button>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving && <Loader2 className="size-4 animate-spin" />}
            ذخیره تغییرات
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditEnvironmentDialog({
  projectId,
  environment,
  open,
  onOpenChange,
  onSaved,
}: {
  projectId: string;
  environment: ProjectDetail["environments"][number];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(environment.name);
  const [type, setType] = useState<"development" | "staging" | "production" | "custom">(
    environment.type as "development" | "staging" | "production" | "custom"
  );
  const [status, setStatus] = useState(environment.status);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (name.trim().length < 2) {
      toast.error("نام محیط باید حداقل ۲ کاراکتر باشد");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(
        `/api/projects/${projectId}/environments/${environment.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: name.trim(), type, status }),
        }
      );
      const json = await response.json();
      if (!response.ok) {
        toast.error(json.error?.message ?? "ذخیره تغییرات ناموفق بود");
        return;
      }
      toast.success("محیط ذخیره شد");
      onOpenChange(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ویرایش محیط</DialogTitle>
          <DialogDescription>
            نام، نوع و وضعیت محیط را تغییر دهید.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label htmlFor="edit-env-name">نام محیط</Label>
            <Input
              id="edit-env-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="mt-1.5"
              autoFocus
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>نوع محیط</Label>
              <Select value={type} onValueChange={(value: typeof type) => setType(value)}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="development">توسعه</SelectItem>
                  <SelectItem value="staging">پیش‌تولید</SelectItem>
                  <SelectItem value="production">تولید</SelectItem>
                  <SelectItem value="custom">سفارشی</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>وضعیت</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">فعال</SelectItem>
                  <SelectItem value="suspended">تعلیق‌شده</SelectItem>
                  <SelectItem value="archived">بایگانی</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            انصراف
          </Button>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving && <Loader2 className="size-4 animate-spin" />}
            ذخیره تغییرات
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditCredentialDialog({
  credential,
  open,
  onOpenChange,
  onSaved,
}: {
  credential: Credential;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(credential.name);
  const [scopes, setScopes] = useState(() => {
    try {
      return credential.scopes
        ? (JSON.parse(credential.scopes) as string[]).join(", ")
        : "";
    } catch {
      return "";
    }
  });
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (name.trim().length < 2) {
      toast.error("نام کلید باید حداقل ۲ کاراکتر باشد");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/credentials/${credential.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          scopes: scopes
            .split(",")
            .map((scope) => scope.trim())
            .filter(Boolean),
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        toast.error(json.error?.message ?? "ذخیره کلید ناموفق بود");
        return;
      }
      toast.success("کلید ذخیره شد");
      onOpenChange(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ویرایش کلید API</DialogTitle>
          <DialogDescription>
            نام و اسکوپ‌های کلید را تغییر دهید. مقدار مخفی کلید قابل ویرایش نیست.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label htmlFor="edit-credential-name">نام کلید</Label>
            <Input
              id="edit-credential-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="mt-1.5"
              autoFocus
            />
          </div>
          <div>
            <Label htmlFor="edit-credential-scopes">اسکوپ‌ها (با کاما جدا کنید)</Label>
            <Input
              id="edit-credential-scopes"
              value={scopes}
              onChange={(event) => setScopes(event.target.value)}
              placeholder="read, write"
              className="mt-1.5 font-mono"
              dir="ltr"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>انصراف</Button>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving && <Loader2 className="size-4 animate-spin" />}
            ذخیره
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------
// Sub-components
// ------------------------------------------------------------

function CreateCredentialDialog({
  projectId,
  envId,
  disabled,
  onCreated,
}: {
  projectId: string;
  envId: string | null;
  disabled?: boolean;
  onCreated: () => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"publishable" | "server_secret" | "admin">("publishable");
  const [scopesInput, setScopesInput] = useState("read");
  const [expiresInDays, setExpiresInDays] = useState("");
  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState<{ secret: string; warning?: string } | null>(null);
  const [showSecret, setShowSecret] = useState(true);
  const [copied, setCopied] = useState(false);

  function reset() {
    setName("");
    setKind("publishable");
    setScopesInput("read");
    setExpiresInDays("");
    setResult(null);
    setShowSecret(true);
    setCopied(false);
  }

  async function handleCreate() {
    if (creating) return;
    if (name.trim().length < 2) {
      toast.error("نام باید حداقل ۲ کاراکتر باشد");
      return;
    }
    setCreating(true);
    try {
      const r = await fetch(`/api/environments/${envId}/credentials`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          kind,
          scopes: scopesInput.split(",").map((s) => s.trim()).filter(Boolean),
          expiresInDays: expiresInDays ? Number(expiresInDays) : null,
        }),
      });
      const json = await r.json();
      if (!r.ok) {
        toast.error(json.error?.message ?? "خطا");
        return;
      }
      setResult(json.data);
      toast.success("کلید ساخته شد");
      onCreated();
      qc.invalidateQueries({ queryKey: ["dashboard", "overview"] });
    } finally {
      setCreating(false);
    }
  }

  function copySecret() {
    if (!result) return;
    navigator.clipboard.writeText(result.secret).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success("در کلیپ‌بورد کپی شد");
    });
  }

  return (
    <>
      <Button
        onClick={() => setOpen(true)}
        size="sm"
        disabled={disabled}
        className="gap-2"
      >
        <Plus className="size-4" />
        صدور کلید
      </Button>

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
        <DialogContent className={result ? "sm:max-w-lg" : ""}>
          {!result ? (
            <>
              <DialogHeader>
                <DialogTitle>صدور کلید جدید</DialogTitle>
                <DialogDescription>
                  کلید فقط یک بار در زمان ساخت نمایش داده می‌شود. آن را در محل امنی ذخیره کنید.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <div>
                  <Label htmlFor="cred-name">نام کلید</Label>
                  <Input
                    id="cred-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="مثلاً: کلید سرور موبایل"
                    className="mt-1.5 bg-card/40"
                    autoFocus
                  />
                </div>
                <div>
                  <Label>نوع کلید</Label>
                  <Select value={kind} onValueChange={(v: typeof kind) => setKind(v)}>
                    <SelectTrigger className="mt-1.5 bg-card/40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="publishable">عمومی (Publishable) — برای کلاینت</SelectItem>
                      <SelectItem value="server_secret">سرور (Server Secret) — فقط سمت سرور</SelectItem>
                      <SelectItem value="admin">مدیر (Admin) — خطرناک، محدود</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="cred-scopes">اسکوپ‌ها (با کاما جدا کنید)</Label>
                  <Input
                    id="cred-scopes"
                    value={scopesInput}
                    onChange={(e) => setScopesInput(e.target.value)}
                    placeholder="read,write"
                    className="mt-1.5 bg-card/40"
                  />
                </div>
                <div>
                  <Label htmlFor="cred-exp">انقضا (روز، اختیاری)</Label>
                  <Input
                    id="cred-exp"
                    type="number"
                    value={expiresInDays}
                    onChange={(e) => setExpiresInDays(e.target.value)}
                    placeholder="خالی = بدون انقضا"
                    className="mt-1.5 bg-card/40"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>انصراف</Button>
                <Button onClick={handleCreate} disabled={creating} className="gap-2">
                  {creating && <Loader2 className="size-4 animate-spin" />}
                  صدور کلید
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>کلید ساخته شد</DialogTitle>
                <DialogDescription>این کلید را همین حالا در یک محل امن کپی کنید. دیگر قابل مشاهده نیست.</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                <div className="relative">
                  <div className="font-mono text-xs bg-card border border-border/60 rounded-lg p-3 pr-10 break-all leading-relaxed">
                    {showSecret ? result.secret : "•".repeat(48)}
                  </div>
                  <div className="absolute top-2 left-2 flex items-center gap-1">
                    <button
                      onClick={() => setShowSecret((s) => !s)}
                      className="size-7 rounded flex items-center justify-center hover:bg-muted text-muted-foreground"
                    >
                      {showSecret ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </button>
                    <button
                      onClick={copySecret}
                      className="size-7 rounded flex items-center justify-center hover:bg-muted text-muted-foreground"
                    >
                      {copied ? <X className="size-3.5" /> : <Copy className="size-3.5" />}
                    </button>
                  </div>
                </div>
                <div className="flex items-start gap-2 p-3 rounded-lg bg-warning/10 border border-warning/30 text-xs text-foreground/90">
                  <AlertTriangle className="size-4 shrink-0 mt-0.5 text-warning" />
                  <span>{result.warning}</span>
                </div>
              </div>
              <DialogFooter>
                <Button onClick={() => setOpen(false)} className="gap-2">
                  متوجه شدم
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RotateButton({
  credId,
  credName,
  projectId,
  onDone,
}: {
  credId: string;
  credName: string;
  projectId: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ secret: string } | null>(null);

  async function handleRotate() {
    setBusy(true);
    try {
      const r = await fetch(`/api/credentials/${credId}/rotate`, {
        method: "POST",
      });
      const json = await r.json();
      if (!r.ok) {
        toast.error(json.error?.message ?? "خطا در چرخش کلید");
        return;
      }
      setResult(json.data);
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        className="gap-1.5 text-xs"
      >
        <RotateCw className="size-3.5" />
        چرخش
      </Button>
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setResult(null); }}>
        <DialogContent>
          {!result ? (
            <>
              <DialogHeader>
                <DialogTitle>چرخش کلید «{credName}»</DialogTitle>
                <DialogDescription>
                  این عملیات کلید قبلی را ابطال کرده و یک کلید جدید صادر می‌کند. این عمل قابل بازگشت نیست.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>انصراف</Button>
                <Button onClick={handleRotate} disabled={busy} variant="destructive" className="gap-2">
                  {busy && <Loader2 className="size-4 animate-spin" />}
                  چرخش کلید
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>کلید جدید صادر شد</DialogTitle>
                <DialogDescription>این کلید جدید را در یک محل امن ذخیره کنید.</DialogDescription>
              </DialogHeader>
              <div className="font-mono text-xs bg-card border border-border/60 rounded-lg p-3 break-all leading-relaxed">
                {result.secret}
              </div>
              <DialogFooter>
                <Button
                  onClick={() => {
                    navigator.clipboard.writeText(result.secret);
                    toast.success("در کلیپ‌بورد کپی شد");
                  }}
                  className="gap-2"
                >
                  <Copy className="size-4" />
                  کپی کلید
                </Button>
                <Button variant="outline" onClick={() => setOpen(false)}>بستن</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RevokeButton({ credId, credName, onDone }: { credId: string; credName: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleRevoke() {
    setBusy(true);
    try {
      const r = await fetch(`/api/credentials/${credId}/revoke`, { method: "POST" });
      const json = await r.json();
      if (!r.ok) {
        toast.error(json.error?.message ?? "خطا");
        return;
      }
      toast.success("کلید ابطال شد");
      setOpen(false);
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => setOpen(true)}
        className="gap-1.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
      >
        <Trash2 className="size-3.5" />
        ابطال
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ابطال کلید «{credName}»</DialogTitle>
            <DialogDescription>
              این کلید دیگر قابل استفاده نخواهد بود. این عمل قابل بازگشت نیست.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>انصراف</Button>
            <Button onClick={handleRevoke} disabled={busy} variant="destructive" className="gap-2">
              {busy && <Loader2 className="size-4 animate-spin" />}
              ابطال کلید
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
