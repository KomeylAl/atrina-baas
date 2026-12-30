"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  Download,
  Search,
  ShieldCheck,
  UserRound,
  Filter,
} from "lucide-react";
import { PageHeader } from "@/components/dashboard/widgets/page-header";
import { EmptyState, Shimmer } from "@/components/dashboard/widgets/common";
import { StatCard } from "@/components/dashboard/widgets/stat-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDashboardInsights, type InsightsAuditLog } from "@/hooks/use-dashboard-insights";
import { formatDateShort, formatNumber, timeAgo } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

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

const CATEGORIES = [
  { id: "all", label: "همه رویدادها" },
  { id: "auth", label: "احراز هویت" },
  { id: "project", label: "پروژه و محیط" },
  { id: "credential", label: "کلیدها" },
  { id: "user", label: "کاربران" },
] as const;

function humanize(action: string) {
  return ACTION_LABELS[action] ?? action;
}

function tone(action: string) {
  if (
    action.includes("revoke") ||
    action.includes("block") ||
    action.includes("delete")
  )
    return {
      tile: "border-destructive/25 bg-destructive/10 text-destructive",
      dot: "bg-destructive",
    };
  if (action.includes("create") || action.includes("signup"))
    return {
      tile: "border-success/25 bg-success/10 text-success",
      dot: "bg-success",
    };
  if (action.includes("rotate") || action.includes("update"))
    return {
      tile: "border-warning/25 bg-warning/10 text-warning",
      dot: "bg-warning",
    };
  if (action.includes("auth") || action.includes("session"))
    return {
      tile: "border-info/25 bg-info/10 text-info",
      dot: "bg-info",
    };
  return {
    tile: "border-primary/25 bg-primary/10 text-primary",
    dot: "bg-primary",
  };
}

function matchesCategory(action: string, category: string) {
  if (category === "all") return true;
  if (category === "auth") return action.startsWith("auth") || action.includes("session");
  if (category === "project")
    return action.startsWith("project") || action.startsWith("environment");
  if (category === "credential") return action.startsWith("credential");
  if (category === "user") return action.startsWith("user");
  return true;
}

function downloadCsv(rows: InsightsAuditLog[]) {
  const header = ["زمان", "عملیات", "کاربر", "نوع منبع", "شناسه منبع"];
  const lines = rows.map((row) => [
    new Date(row.createdAt).toISOString(),
    row.action,
    row.actor?.email ?? "system",
    row.resourceType ?? "",
    row.resourceId ?? "",
  ]);
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const csv = [header, ...lines]
    .map((line) => line.map((cell) => escape(String(cell))).join(","))
    .join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `atrina-audit-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function AuditLogsView() {
  const { data, isLoading } = useDashboardInsights();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]["id"]>("all");

  const logs = data?.auditLogs ?? [];

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return logs.filter((log) => {
      const haystack = [
        log.action,
        log.actor?.email ?? "",
        log.actor?.displayName ?? "",
        log.resourceType ?? "",
        log.resourceId ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return (!term || haystack.includes(term)) && matchesCategory(log.action, category);
    });
  }, [logs, search, category]);

  const uniqueActors = new Set(
    logs.map((log) => log.actor?.email).filter(Boolean)
  ).size;
  const sensitive = logs.filter(
    (log) => log.action.includes("revoke") || log.action.includes("block")
  ).length;
  const latest = logs[0]?.createdAt;

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        eyebrow="Observe"
        title="گزارش ممیزی"
        description="هر عملیات حساس با زمان، کاربر و منبع ثبت می‌شود. این گزارش برای پاسخ‌گویی و بررسی امنیتی است."
        icon={ShieldCheck}
        actions={
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => downloadCsv(filtered)}
            disabled={filtered.length === 0}
          >
            <Download className="size-4" />
            خروجی CSV
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard
          label="کل رویدادها"
          value={logs.length}
          icon={Activity}
          accent="primary"
          hint="ثبت‌شده در حساب شما"
          loading={isLoading}
        />
        <StatCard
          label="کاربران فعال"
          value={uniqueActors}
          icon={UserRound}
          accent="info"
          hint="با عملیات ثبت‌شده"
          loading={isLoading}
        />
        <StatCard
          label="عملیات حساس"
          value={sensitive}
          icon={ShieldCheck}
          accent="warning"
          hint="ابطال یا مسدودسازی"
          loading={isLoading}
        />
        <StatCard
          label="آخرین رویداد"
          value={latest ? timeAgo(latest) : "—"}
          icon={Filter}
          accent="success"
          hint="آخرین فعالیت ثبت‌شده"
          loading={isLoading}
        />
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="جستجوی عملیات، کاربر یا منبع…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="ps-9"
            aria-label="جستجوی رویداد"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border/60 bg-surface-1/70 p-1">
          {CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setCategory(item.id)}
              className={cn(
                "whitespace-nowrap rounded-lg px-3 py-1.5 text-[11.5px] font-medium transition-all",
                category === item.id
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="surface-card overflow-hidden rounded-2xl">
          <div className="border-b border-border/60 px-5 py-4">
            <Shimmer className="h-3 w-32" />
          </div>
          <div className="space-y-1 p-2">
            {Array.from({ length: 7 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 px-3 py-3">
                <Shimmer className="size-9 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Shimmer className="h-3 w-1/2" />
                  <Shimmer className="h-2.5 w-1/3" />
                </div>
                <Shimmer className="h-3 w-16" />
              </div>
            ))}
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card rounded-2xl">
          <EmptyState
            icon={ShieldCheck}
            title={logs.length === 0 ? "هنوز رویدادی ثبت نشده" : "رویدادی پیدا نشد"}
            description={
              logs.length === 0
                ? "عملیات حساس مانند ورود، ساخت کلید یا تغییر کاربران، به‌صورت خودکار اینجا ثبت می‌شوند."
                : "عبارت جستجو یا دسته‌بندی را تغییر دهید."
            }
            action={
              logs.length > 0 ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setCategory("all");
                  }}
                >
                  پاک کردن فیلترها
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="surface-card overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
            <div className="text-[12px] text-muted-foreground">
              {formatNumber(filtered.length)} رویداد
            </div>
            <div className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
              <ShieldCheck className="size-3.5 text-success" />
              لاگ‌ها فقط-خواندنی هستند و قابل ویرایش نیستند.
            </div>
          </div>
          <ul className="divide-y divide-border/50">
            {filtered.slice(0, 100).map((log) => {
              const style = tone(log.action);
              return (
                <li
                  key={log.id}
                  className="group flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-accent/35 sm:px-5"
                >
                  <div
                    className={cn(
                      "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border",
                      style.tile
                    )}
                  >
                    <Activity className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-[12.5px] font-medium">
                        {humanize(log.action)}
                      </span>
                      <span
                        className="rounded border border-border/60 bg-card/50 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground"
                        dir="ltr"
                      >
                        {log.action}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <UserRound className="size-3" />
                        <span dir="ltr">{log.actor?.email ?? "system"}</span>
                      </span>
                      {log.resourceType ? (
                        <span className="flex items-center gap-1">
                          <span className={cn("size-1.5 rounded-full", style.dot)} />
                          {log.resourceType}
                        </span>
                      ) : null}
                      <span>{formatDateShort(log.createdAt)}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-left">
                    <div className="text-[10.5px] font-medium text-foreground">
                      {timeAgo(log.createdAt)}
                    </div>
                    <div className="mt-0.5 text-[9px] text-muted-foreground">
                      {new Intl.DateTimeFormat("fa-IR", {
                        hour: "2-digit",
                        minute: "2-digit",
                      }).format(new Date(log.createdAt))}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
