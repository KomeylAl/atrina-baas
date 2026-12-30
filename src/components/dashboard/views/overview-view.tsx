"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  Boxes,
  Check,
  CircleDashed,
  Database,
  Gauge,
  KeyRound,
  Layers,
  Plus,
  Rocket,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { useAuth } from "@/stores/auth-store";
import { formatNumber, timeAgo, toPersianDigits } from "@/lib/utils/format";
import { StatusBadge } from "@/components/common/status-badge";
import { StatCard } from "@/components/dashboard/widgets/stat-card";
import { UsageAreaChart } from "@/components/dashboard/widgets/usage-area-chart";
import { StatSkeletonGrid, Shimmer } from "@/components/dashboard/widgets/common";
import { cn } from "@/lib/utils";
import type { View } from "@/lib/dashboard/routes";

type OverviewData = {
  stats: {
    orgs: number;
    projects: number;
    environments: number;
    credentials: number;
    auditLogs: number;
    requests: number;
    members: number;
  };
  recentLogs: Array<{
    id: string;
    action: string;
    resourceType: string | null;
    actorEmail: string | null;
    createdAt: string;
  }>;
  usage: {
    total: number;
    byMetric: Record<string, number>;
    byDay: Array<{ date: string; value: number }>;
  };
  projects: Array<{
    id: string;
    name: string;
    slug: string;
    description: string | null;
    status: string;
    createdAt: string;
    environments: Array<{ id: string; name: string; type: string; status: string }>;
    _count: { environments: number; auditLogs: number };
  }>;
};

const ACTION_LABELS: Record<string, string> = {
  "auth.login": "ورود موفق به داشبورد",
  "auth.logout": "خروج از حساب",
  "auth.signup": "ایجاد حساب کاربری",
  "project.create": "پروژه جدید ساخته شد",
  "project.update": "اطلاعات پروژه ویرایش شد",
  "project.delete": "پروژه بایگانی شد",
  "environment.create": "محیط جدید ساخته شد",
  "environment.update": "محیط ویرایش شد",
  "environment.delete": "محیط حذف شد",
  "credential.create": "کلید API صادر شد",
  "credential.update": "کلید API ویرایش شد",
  "credential.rotate": "کلید API چرخش یافت",
  "credential.revoke": "کلید API ابطال شد",
  "organization.create": "سازمان جدید ساخته شد",
  "organization.update": "اطلاعات سازمان ویرایش شد",
  "organization.delete": "سازمان حذف شد",
  "product.create": "محصول ساخته شد",
  "product.update": "محصول ویرایش شد",
  "product.delete": "محصول حذف شد",
  "plan.create": "طرح ساخته شد",
  "plan.update": "طرح ویرایش شد",
  "plan.delete": "طرح حذف شد",
  "notification_template.update": "قالب پیام ویرایش شد",
  "notification_template.delete": "قالب پیام حذف شد",
  "webhook_endpoint.update": "وب‌هوک ویرایش شد",
  "webhook_endpoint.delete": "وب‌هوک حذف شد",
  "webhook_endpoint.rotate_secret": "کلید امضای وب‌هوک چرخش یافت",
  "storage.upload": "فایل آپلود شد",
  "storage.delete": "فایل حذف شد",
  "billing_provider.update": "فروشگاه ویرایش شد",
  "billing_provider.delete": "فروشگاه حذف شد",
  "platform_user.update": "پروفایل ویرایش شد",
  "user.block": "کاربر مسدود شد",
  "user.unblock": "کاربر فعال شد",
  "session.revoke": "نشست‌های کاربر ابطال شد",
};

function humanizeAction(action: string) {
  return ACTION_LABELS[action] ?? action;
}

function actionTone(action: string) {
  if (
    action.includes("revoke") ||
    action.includes("block") ||
    action.includes("delete")
  )
    return "bg-destructive/10 text-destructive";
  if (action.includes("create") || action.includes("signup"))
    return "bg-success/10 text-success";
  if (action.includes("rotate") || action.includes("update"))
    return "bg-warning/10 text-warning";
  if (action.includes("auth") || action.includes("session"))
    return "bg-info/10 text-info";
  return "bg-primary/10 text-primary";
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 5) return "شب‌زنده‌داری بخیر";
  if (hour < 12) return "صبح بخیر";
  if (hour < 17) return "وقت بخیر";
  return "شب بخیر";
}

const MODULES = [
  { label: "Auth", icon: ShieldCheck },
  { label: "Data", icon: Database },
  { label: "Storage", icon: Server },
  { label: "Billing", icon: Wallet },
];

export function OverviewView({ onNavigate }: { onNavigate: (v: View) => void }) {
  const user = useAuth((s) => s.user);
  const { data, isLoading } = useQuery<OverviewData>({
    queryKey: ["dashboard", "overview"],
    queryFn: async () => {
      const res = await fetch("/api/dashboard/overview");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error?.message ?? "خطا");
      return json.data as OverviewData;
    },
    staleTime: 30 * 1000,
    refetchOnMount: true,
  });

  const stats =
    data?.stats ?? {
      orgs: 0,
      projects: 0,
      environments: 0,
      credentials: 0,
      auditLogs: 0,
      requests: 0,
      members: 0,
    };
  const recentLogs = data?.recentLogs ?? [];
  const projects = data?.projects ?? [];
  const byDay = data?.usage?.byDay ?? [];

  const chartData = useMemo(
    () =>
      byDay.map((point) => {
        const date = new Date(`${point.date}T00:00:00`);
        return {
          label: new Intl.DateTimeFormat("fa-IR", {
            month: "short",
            day: "numeric",
          }).format(date),
          value: point.value,
        };
      }),
    [byDay]
  );

  const usageSpark = byDay.map((point) => point.value);
  const weekNow = usageSpark.slice(-7).reduce((sum, value) => sum + value, 0);
  const weekBefore = usageSpark
    .slice(-14, -7)
    .reduce((sum, value) => sum + value, 0);
  const weekDelta =
    weekBefore > 0 ? Math.round(((weekNow - weekBefore) / weekBefore) * 100) : null;
  const peak = Math.max(...usageSpark, 0);
  const dailyAverage = Math.round(stats.requests / 30);

  const quickSteps = [
    {
      title: "یک پروژه بسازید",
      description: "ساختار اپلیکیشن شما از اینجا شروع می‌شود.",
      done: stats.projects > 0,
      onClick: () => onNavigate({ name: "projects" }),
      icon: Layers,
    },
    {
      title: "محیط‌ها را تنظیم کنید",
      description: "Development، Staging و Production.",
      done: stats.environments > 0,
      onClick: () => onNavigate({ name: "projects" }),
      icon: Gauge,
    },
    {
      title: "اولین کلید API را صادر کنید",
      description: "برای اتصال امن اپ به داده‌ها.",
      done: stats.credentials > 0,
      onClick: () => onNavigate({ name: "credentials" }),
      icon: KeyRound,
    },
    {
      title: "رویدادها را پایش کنید",
      description: "هر عملیات حساس ثبت می‌شود.",
      done: stats.auditLogs > 0,
      onClick: () => onNavigate({ name: "audit-logs" }),
      icon: ShieldCheck,
    },
  ];
  const completed = quickSteps.filter((step) => step.done).length;
  const progress = Math.round((completed / quickSteps.length) * 100);

  const today = new Intl.DateTimeFormat("fa-IR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-5 p-4 sm:p-6 lg:p-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-border/70 surface-card noise-overlay">
        <div
          className="pointer-events-none absolute inset-0 grid-bg grid-mask opacity-70"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -right-20 -top-28 size-[360px] rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(circle, oklch(0.64 0.24 296 / 0.4) 0%, transparent 68%)",
          }}
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-32 left-1/4 size-[320px] rounded-full blur-3xl opacity-70"
          style={{
            background:
              "radial-gradient(circle, oklch(0.62 0.23 332 / 0.28) 0%, transparent 70%)",
          }}
          aria-hidden
        />

        <div className="relative grid gap-8 p-6 sm:p-8 md:grid-cols-[1.25fr_0.75fr] md:items-center lg:p-10">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-[10.5px] font-medium text-primary">
              <Sparkles className="size-3" />
              {greeting()}، {user?.displayName ?? user?.email?.split("@")[0] ?? "دوست عزیز"}
              <span className="mx-0.5 h-3 w-px bg-primary/25" />
              <span className="text-primary/80">{today}</span>
            </div>

            <h1 className="mt-5 text-balance text-[26px] font-bold leading-[1.3] tracking-tight sm:text-[32px] lg:text-[34px]">
              همه‌چیز برای ساختن،
              <br className="hidden sm:block" />
              <span className="brand-text-gradient"> در یک فضای کاری.</span>
            </h1>
            <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
              زیرساخت آماده‌ی احراز هویت، داده، ذخیره‌سازی و پرداخت را در یک داشبورد
              یکپارچه مدیریت کنید. تمرکز شما فقط روی محصول باشد.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate({ name: "projects" })}
                className="group inline-flex h-10 items-center gap-2 rounded-xl brand-gradient px-4 text-[13px] font-semibold text-primary-foreground shadow-[0_1px_0_0_oklch(1_0_0/0.2)_inset,0_10px_24px_-10px_oklch(0.55_0.23_296/0.8)] transition-all hover:brightness-110 active:translate-y-px"
              >
                <Plus className="size-4" />
                پروژه جدید
                <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: "sdk-center" })}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-border/80 bg-card/50 px-4 text-[13px] font-medium text-foreground transition-colors hover:border-primary/30 hover:bg-accent/60"
              >
                <Terminal className="size-4 text-muted-foreground" />
                اتصال به SDK
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ name: "usage" })}
                className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
              >
                <Activity className="size-4" />
                مشاهده استفاده
              </button>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-70" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-success" />
                </span>
                {formatNumber(stats.projects)} پروژه فعال
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Server className="size-3.5 text-primary/70" />
                {formatNumber(stats.environments)} محیط ایزوله
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="size-3.5 text-info/80" />
                {formatNumber(stats.members)} عضو فعال
              </span>
            </div>
          </div>

          {/* Decorative platform orbit */}
          <div className="relative hidden h-[248px] select-none md:block" aria-hidden>
            <div className="absolute left-1/2 top-1/2 size-[238px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/15" />
            <div className="absolute left-1/2 top-1/2 size-[176px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-primary/20" />
            <div className="absolute left-1/2 top-1/2 size-[112px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/25 bg-primary/5" />
            <div className="absolute left-1/2 top-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-2xl brand-gradient shadow-[0_20px_50px_-20px_oklch(0.6_0.23_296/0.9)]">
              <AtrinaCore />
            </div>

            {MODULES.map((module, index) => {
              const positions = [
                "left-1/2 top-0 -translate-x-1/2",
                "right-0 top-1/2 -translate-y-1/2",
                "left-1/2 bottom-0 -translate-x-1/2",
                "left-0 top-1/2 -translate-y-1/2",
              ];
              return (
                <div
                  key={module.label}
                  className={cn(
                    "absolute flex items-center gap-1.5 rounded-full border border-border/80 bg-card/80 px-2.5 py-1.5 text-[10px] font-medium text-foreground shadow-lg backdrop-blur animate-float",
                    positions[index]
                  )}
                  style={{ animationDelay: `${index * 0.9}s` }}
                >
                  <module.icon className="size-3 text-primary" />
                  {module.label}
                </div>
              );
            })}

            <div className="absolute bottom-1 right-1 rounded-xl border border-border/70 bg-card/70 px-3 py-2 text-[10px] text-muted-foreground backdrop-blur">
              <span className="block font-mono text-[9px] text-primary" dir="ltr">
                api.atrina.io/v1
              </span>
              <span className="mt-0.5 flex items-center gap-1">
                <Zap className="size-2.5 text-warning" />
                آماده دریافت ترافیک
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* KPIs */}
      {isLoading ? (
        <StatSkeletonGrid count={4} />
      ) : (
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <StatCard
            label="درخواست‌های API"
            value={stats.requests}
            icon={Activity}
            accent="primary"
            sparkline={usageSpark}
            trend={
              weekDelta === null
                ? undefined
                : {
                    value: `${toPersianDigits(Math.abs(weekDelta))}٪`,
                    direction: weekDelta >= 0 ? "up" : "down",
                    label: "نسبت به هفته قبل",
                  }
            }
            hint="مجموع ۳۰ روز اخیر"
            onClick={() => onNavigate({ name: "usage" })}
          />
          <StatCard
            label="پروژه‌ها"
            value={stats.projects}
            icon={Layers}
            accent="info"
            hint={`${formatNumber(stats.environments)} محیط فعال`}
            onClick={() => onNavigate({ name: "projects" })}
          />
          <StatCard
            label="کلیدهای فعال"
            value={stats.credentials}
            icon={KeyRound}
            accent="warning"
            hint="publishable و server"
            onClick={() => onNavigate({ name: "credentials" })}
          />
          <StatCard
            label="رویدادهای ممیزی"
            value={stats.auditLogs}
            icon={ShieldCheck}
            accent="success"
            hint="عملیات حساس ثبت‌شده"
            onClick={() => onNavigate({ name: "audit-logs" })}
          />
        </div>
      )}

      {/* Chart + quick start */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="surface-card relative overflow-hidden rounded-2xl p-5 sm:p-6 lg:col-span-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-semibold tracking-tight">ترافیک API</h3>
                <span className="rounded-full border border-border/70 bg-card/60 px-2 py-0.5 text-[10px] text-muted-foreground">
                  ۳۰ روز اخیر
                </span>
              </div>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                مجموع درخواست‌های ثبت‌شده در تمام محیط‌ها
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px]">
              <div className="text-right">
                <div className="text-muted-foreground">میانگین روزانه</div>
                <div className="numeric mt-0.5 font-semibold">{formatNumber(dailyAverage)}</div>
              </div>
              <div className="h-8 w-px bg-border/70" />
              <div className="text-right">
                <div className="text-muted-foreground">اوج</div>
                <div className="numeric mt-0.5 font-semibold">{formatNumber(peak)}</div>
              </div>
            </div>
          </div>

          <div className="mt-4">
            {isLoading ? (
              <Shimmer className="h-[260px] w-full rounded-xl" />
            ) : (
              <UsageAreaChart
                data={chartData}
                height={260}
                emptyLabel="ترافیکی ثبت نشده؛ با اولین فراخوانی API نمودار زنده می‌شود."
              />
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/60 pt-4">
            {Object.entries(data?.usage?.byMetric ?? {})
              .sort((a, b) => b[1] - a[1])
              .slice(0, 4)
              .map(([metric, value]) => (
                <div
                  key={metric}
                  className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/40 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="size-1.5 rounded-full bg-primary" />
                  <span className="font-mono text-muted-foreground" dir="ltr">
                    {metric}
                  </span>
                  <span className="numeric font-semibold">{formatNumber(value)}</span>
                </div>
              ))}
            {Object.keys(data?.usage?.byMetric ?? {}).length === 0 ? (
              <span className="text-[11px] text-muted-foreground">
                متریک‌ها پس از ثبت اولین درخواست نمایش داده می‌شوند.
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate({ name: "usage" })}
                className="ms-auto inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                تحلیل کامل
                <ArrowLeft className="size-3" />
              </button>
            )}
          </div>
        </div>

        {/* Quick start */}
        <div className="surface-card relative overflow-hidden rounded-2xl p-5 sm:p-6">
          <div
            className="pointer-events-none absolute -right-16 -top-20 size-44 rounded-full opacity-70 blur-3xl"
            style={{
              background:
                "radial-gradient(circle, oklch(0.64 0.23 296 / 0.25) 0%, transparent 70%)",
            }}
            aria-hidden
          />
          <div className="relative">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
                  <Rocket className="size-4 text-primary" />
                  شروع سریع
                </h3>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  {completed === quickSteps.length
                    ? "همه مراحل آماده‌سازی کامل شده است."
                    : `${toPersianDigits(quickSteps.length - completed)} گام تا راه‌اندازی کامل`}
                </p>
              </div>
              <span className="numeric rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {toPersianDigits(progress)}٪
              </span>
            </div>

            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted/70">
              <div
                className="brand-gradient h-full rounded-full transition-[width] duration-700"
                style={{ width: `${progress}%` }}
              />
            </div>

            <div className="mt-4 space-y-1.5">
              {quickSteps.map((step, index) => (
                <button
                  key={step.title}
                  type="button"
                  onClick={step.onClick}
                  className="group flex w-full items-center gap-3 rounded-xl p-2 text-right transition-colors hover:bg-accent/50"
                >
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold transition-colors",
                      step.done
                        ? "border-success/30 bg-success/12 text-success"
                        : "border-border/70 bg-card/50 text-muted-foreground"
                    )}
                  >
                    {step.done ? (
                      <Check className="size-3.5" />
                    ) : (
                      toPersianDigits(index + 1)
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block text-[12.5px] font-medium",
                        step.done && "text-muted-foreground line-through decoration-success/40"
                      )}
                    >
                      {step.title}
                    </span>
                    <span className="mt-0.5 block truncate text-[10.5px] text-muted-foreground">
                      {step.description}
                    </span>
                  </span>
                  <ArrowLeft className="size-3.5 shrink-0 text-muted-foreground/60 transition-all group-hover:-translate-x-0.5 group-hover:text-primary" />
                </button>
              ))}
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-xl border border-border/60 bg-surface-1/60 p-2.5 text-[10.5px] text-muted-foreground">
              <CircleDashed className="size-3.5 shrink-0 text-primary/70" />
              <span>
                راهنما: با{" "}
                <kbd className="rounded border border-border bg-card px-1 font-mono text-[9px]">
                  Ctrl K
                </kbd>{" "}
                سریع‌تر جابه‌جا شوید.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Activity + projects */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="surface-card rounded-2xl lg:col-span-2">
          <div className="flex items-center justify-between gap-3 border-b border-border/60 px-5 py-4 sm:px-6">
            <div>
              <h3 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
                فعالیت‌های اخیر
              </h3>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                آخرین رویدادهای ثبت‌شده در حساب شما
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ name: "audit-logs" })}
              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-primary transition-colors hover:text-primary/80"
            >
              همه رویدادها
              <ArrowLeft className="size-3" />
            </button>
          </div>
          <div className="p-2 sm:p-3">
            {isLoading ? (
              <div className="space-y-2 p-3">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="flex items-center gap-3">
                    <Shimmer className="size-9 rounded-xl" />
                    <div className="flex-1 space-y-2">
                      <Shimmer className="h-3 w-1/2" />
                      <Shimmer className="h-2.5 w-1/3" />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentLogs.length === 0 ? (
              <div className="px-4 py-10 text-center text-[12.5px] text-muted-foreground">
                هنوز هیچ رویدادی ثبت نشده است. اولین عملیات شما اینجا نمایش داده می‌شود.
              </div>
            ) : (
              <ul className="space-y-0.5">
                {recentLogs.slice(0, 6).map((log, index) => (
                  <li
                    key={log.id}
                    className="group relative flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-accent/40"
                  >
                    {index < Math.min(recentLogs.length, 6) - 1 ? (
                      <span className="absolute start-[27px] top-[38px] h-[calc(100%-24px)] w-px bg-border/60" />
                    ) : null}
                    <span
                      className={cn(
                        "relative z-10 flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/50",
                        actionTone(log.action)
                      )}
                    >
                      <Activity className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[12.5px] font-medium">
                          {humanizeAction(log.action)}
                        </span>
                        {log.resourceType ? (
                          <span className="hidden rounded border border-border/60 bg-card/50 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground sm:inline" dir="ltr">
                            {log.resourceType}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                        <span className="truncate" dir="ltr">{log.actorEmail ?? "system"}</span>
                        <span className="size-0.5 rounded-full bg-muted-foreground/60" />
                        <span>{timeAgo(log.createdAt)}</span>
                      </div>
                    </div>
                    <ArrowLeft className="size-3.5 shrink-0 text-muted-foreground/0 transition-all group-hover:text-muted-foreground" />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="surface-card rounded-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-border/60 px-5 py-4">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">پروژه‌های شما</h3>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                دسترسی سریع به آخرین پروژه‌ها
              </p>
            </div>
            <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[10px] text-muted-foreground">
              {formatNumber(stats.projects)}
            </span>
          </div>
          <div className="p-2">
            {isLoading ? (
              <div className="space-y-2 p-2">
                {Array.from({ length: 3 }).map((_, index) => (
                  <Shimmer key={index} className="h-16 w-full rounded-xl" />
                ))}
              </div>
            ) : projects.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Boxes className="mx-auto mb-2 size-6 text-muted-foreground/60" />
                <p className="text-[12px] text-muted-foreground">
                  هنوز پروژه‌ای نساخته‌اید.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate({ name: "projects" })}
                  className="mt-2 text-[11px] font-medium text-primary hover:underline"
                >
                  ساخت اولین پروژه
                </button>
              </div>
            ) : (
              <div className="space-y-0.5">
                {projects.slice(0, 4).map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() =>
                      onNavigate({ name: "project-detail", projectId: project.id })
                    }
                    className="group flex w-full items-center gap-3 rounded-xl p-2.5 text-right transition-colors hover:bg-accent/45"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-info/20 bg-info/10 text-info">
                      <Layers className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium">
                        {project.name}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <span className="font-mono" dir="ltr">
                          {project.slug}
                        </span>
                        <span className="size-0.5 rounded-full bg-muted-foreground/60" />
                        {formatNumber(project._count.environments)} محیط
                      </span>
                    </span>
                    <StatusBadge value={project.status} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="border-t border-border/60 p-2">
            <button
              type="button"
              onClick={() => onNavigate({ name: "projects" })}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
            >
              مدیریت همه پروژه‌ها
              <ArrowLeft className="size-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AtrinaCore() {
  return (
    <svg width="34" height="34" viewBox="0 0 48 48" fill="none" aria-hidden>
      <path
        d="M14 36 L23 12 L25 12 L34 36"
        stroke="white"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18 26 L30 26"
        stroke="white"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="24" cy="22" r="1.6" fill="white" opacity="0.9" />
    </svg>
  );
}
