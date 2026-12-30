"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
} from "lucide-react";
import { PageHeader } from "@/components/dashboard/widgets/page-header";
import { EmptyState, Shimmer } from "@/components/dashboard/widgets/common";
import { StatCard } from "@/components/dashboard/widgets/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { CopyButton } from "@/components/common/copy-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDashboardInsights } from "@/hooks/use-dashboard-insights";
import { formatDateShort, formatNumber, timeAgo } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import type { View } from "@/lib/dashboard/routes";

const KIND_FILTERS = [
  { id: "all", label: "همه" },
  { id: "publishable", label: "عمومی" },
  { id: "server_secret", label: "سرور" },
  { id: "admin", label: "مدیر" },
] as const;

export function CredentialsView({
  onNavigate,
}: {
  onNavigate?: (view: View) => void;
}) {
  const { data, isLoading } = useDashboardInsights();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<(typeof KIND_FILTERS)[number]["id"]>("all");

  const credentials = data?.credentials ?? [];
  const totals = data?.totals;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return credentials.filter((credential) => {
      const matchesTerm =
        !term ||
        credential.name.toLowerCase().includes(term) ||
        credential.keyPrefix.toLowerCase().includes(term) ||
        credential.environment.name.toLowerCase().includes(term) ||
        credential.environment.project.name.toLowerCase().includes(term);
      const matchesKind = kind === "all" || credential.kind === kind;
      return matchesTerm && matchesKind;
    });
  }, [credentials, search, kind]);

  const expiring = credentials.filter(
    (credential) =>
      credential.status === "active" &&
      credential.expiresAt &&
      new Date(credential.expiresAt).getTime() - Date.now() < 7 * 24 * 3600 * 1000
  );

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        eyebrow="Develop"
        title="کلیدهای API"
        description="همه کلیدهای صادرشده در پروژه‌ها و محیط‌ها. کلیدهای حساس فقط یک بار در زمان ساخت نمایش داده می‌شوند."
        icon={KeyRound}
        actions={
          <Button
            className="gap-2"
            onClick={() => onNavigate?.({ name: "projects" })}
          >
            <Plus className="size-4" />
            صدور کلید جدید
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard
          label="کل کلیدها"
          value={totals?.credentials ?? credentials.length}
          icon={KeyRound}
          accent="primary"
          hint="در تمام پروژه‌ها"
          loading={isLoading}
        />
        <StatCard
          label="کلیدهای فعال"
          value={totals?.activeCredentials ?? 0}
          icon={ShieldCheck}
          accent="success"
          hint="آماده استفاده"
          loading={isLoading}
        />
        <StatCard
          label="منقضی تا ۷ روز"
          value={expiring.length}
          icon={CalendarClock}
          accent="warning"
          hint="نیازمند چرخش یا تمدید"
          loading={isLoading}
        />
        <StatCard
          label="کلیدهای سرور"
          value={credentials.filter((c) => c.kind === "server_secret").length}
          icon={AlertTriangle}
          accent="destructive"
          hint="دسترسی کامل — با احتیاط"
          loading={isLoading}
        />
      </div>

      {expiring.length > 0 ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning/8 px-4 py-3 text-[12px] text-foreground/90">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>
            {formatNumber(expiring.length)} کلید تا کمتر از ۷ روز منقضی می‌شود. برای جلوگیری از
            قطع سرویس، کلیدها را از صفحه پروژه چرخش دهید.
          </span>
        </div>
      ) : null}

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="جستجوی نام، پیشوند یا پروژه…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="ps-9"
            aria-label="جستجوی کلید"
          />
        </div>
        <div className="grid grid-cols-4 gap-0.5 rounded-xl border border-border/60 bg-surface-1/70 p-1">
          {KIND_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setKind(item.id)}
              className={cn(
                "whitespace-nowrap rounded-lg px-2.5 py-1.5 text-center text-[11.5px] font-medium transition-all",
                kind === item.id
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
          <div className="border-b border-border/60 px-5 py-3">
            <Shimmer className="h-3 w-28" />
          </div>
          <div className="space-y-0.5 p-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 px-3 py-3.5">
                <Shimmer className="size-9 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Shimmer className="h-3 w-1/3" />
                  <Shimmer className="h-2.5 w-1/4" />
                </div>
                <Shimmer className="hidden h-3 w-20 sm:block" />
                <Shimmer className="h-5 w-16 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      ) : credentials.length === 0 ? (
        <div className="surface-card rounded-2xl">
          <EmptyState
            icon={KeyRound}
            title="هنوز کلیدی صادر نشده"
            description="برای اتصال اپلیکیشن به داده‌ها، به یک پروژه بروید و در محیط دلخواه کلید API بسازید."
            action={
              <Button onClick={() => onNavigate?.({ name: "projects" })} className="gap-2">
                <Plus className="size-4" />
                رفتن به پروژه‌ها
              </Button>
            }
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface-card rounded-2xl">
          <EmptyState
            icon={Search}
            title="کلیدی پیدا نشد"
            description="عبارت جستجو یا فیلتر نوع کلید را تغییر دهید."
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setKind("all");
                }}
              >
                پاک کردن فیلترها
              </Button>
            }
          />
        </div>
      ) : (
        <div className="surface-card overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
            <div className="text-[12px] text-muted-foreground">
              {formatNumber(filtered.length)} کلید
            </div>
            <div className="hidden items-center gap-1.5 text-[10.5px] text-muted-foreground sm:flex">
              <ShieldCheck className="size-3.5 text-success" />
              پیشوندها قابل اشتراک‌گذاری هستند؛ مقدار کامل هرگز نمایش داده نمی‌شود.
            </div>
          </div>

          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[880px] text-sm">
              <thead>
                <tr className="border-b border-border/60 text-[10.5px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-5 py-3 text-right font-medium">کلید</th>
                  <th className="px-3 py-3 text-right font-medium">نوع</th>
                  <th className="px-3 py-3 text-right font-medium">پروژه / محیط</th>
                  <th className="px-3 py-3 text-right font-medium">آخرین استفاده</th>
                  <th className="px-3 py-3 text-right font-medium">انقضا</th>
                  <th className="px-3 py-3 text-right font-medium">وضعیت</th>
                  <th className="px-5 py-3 text-left font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {filtered.map((credential) => {
                  const expiringSoon =
                    credential.expiresAt &&
                    new Date(credential.expiresAt).getTime() - Date.now() <
                      7 * 24 * 3600 * 1000;
                  return (
                    <tr
                      key={credential.id}
                      className="group transition-colors hover:bg-accent/35"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              "flex size-9 shrink-0 items-center justify-center rounded-lg border",
                              credential.kind === "publishable"
                                ? "border-info/20 bg-info/10 text-info"
                                : credential.kind === "server_secret"
                                  ? "border-warning/20 bg-warning/10 text-warning"
                                  : "border-destructive/20 bg-destructive/10 text-destructive"
                            )}
                          >
                            <KeyRound className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[12.5px] font-medium">
                              {credential.name}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1">
                              <span
                                className="max-w-[140px] truncate font-mono text-[10px] text-muted-foreground"
                                dir="ltr"
                              >
                                {credential.keyPrefix}…
                              </span>
                              <CopyButton
                                value={credential.keyPrefix}
                                successMessage="پیشوند کلید کپی شد"
                                className="size-5"
                              />
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        <StatusBadge value={credential.kind} />
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="text-[12px] font-medium">
                          {credential.environment.project.name}
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                          {credential.environment.name}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-[11.5px] text-muted-foreground">
                        {credential.lastUsedAt ? timeAgo(credential.lastUsedAt) : "هرگز"}
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className={cn(
                            "text-[11.5px]",
                            expiringSoon ? "font-medium text-warning" : "text-muted-foreground"
                          )}
                        >
                          {credential.expiresAt
                            ? formatDateShort(credential.expiresAt)
                            : "بدون انقضا"}
                        </span>
                      </td>
                      <td className="px-3 py-3.5">
                        <StatusBadge value={credential.status} />
                      </td>
                      <td className="px-5 py-3.5 text-left">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="gap-1 text-[11px] text-muted-foreground opacity-70 group-hover:opacity-100"
                          onClick={() =>
                            onNavigate?.({
                              name: "project-detail",
                              projectId: credential.environment.project.id,
                              envId: credential.environment.id,
                              tab: "credentials",
                            })
                          }
                        >
                          مدیریت
                          <ArrowLeft className="size-3" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Compact cards for tablet / mobile */}
          <div className="grid gap-2 p-2 sm:grid-cols-2 lg:hidden">
            {filtered.map((credential) => {
              const expiringSoon =
                credential.expiresAt &&
                new Date(credential.expiresAt).getTime() - Date.now() <
                  7 * 24 * 3600 * 1000;
              return (
                <div
                  key={credential.id}
                  className="rounded-xl border border-border/60 bg-card/30 p-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-lg border",
                          credential.kind === "publishable"
                            ? "border-info/20 bg-info/10 text-info"
                            : credential.kind === "server_secret"
                              ? "border-warning/20 bg-warning/10 text-warning"
                              : "border-destructive/20 bg-destructive/10 text-destructive"
                        )}
                      >
                        <KeyRound className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[12.5px] font-semibold">{credential.name}</div>
                        <div className="mt-0.5 flex items-center gap-1">
                          <span className="max-w-[150px] truncate font-mono text-[10px] text-muted-foreground" dir="ltr">
                            {credential.keyPrefix}…
                          </span>
                          <CopyButton value={credential.keyPrefix} successMessage="پیشوند کلید کپی شد" className="size-5" />
                        </div>
                      </div>
                    </div>
                    <StatusBadge value={credential.status} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-border/50 bg-surface-1/40 p-2.5 text-[10.5px]">
                    <div>
                      <div className="text-muted-foreground">نوع</div>
                      <div className="mt-1"><StatusBadge value={credential.kind} /></div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">پروژه / محیط</div>
                      <div className="mt-1 truncate text-[11px]">
                        {credential.environment.project.name} · {credential.environment.name}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">آخرین استفاده</div>
                      <div className="mt-1 text-[11px]">
                        {credential.lastUsedAt ? timeAgo(credential.lastUsedAt) : "هرگز"}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">انقضا</div>
                      <div className={cn("mt-1 text-[11px]", expiringSoon && "font-medium text-warning")}>
                        {credential.expiresAt ? formatDateShort(credential.expiresAt) : "بدون انقضا"}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2.5">
                    <span className="text-[10px] text-muted-foreground">
                      ساخته‌شده در {formatDateShort(credential.createdAt)}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1 text-[11px] text-primary"
                      onClick={() =>
                        onNavigate?.({
                          name: "project-detail",
                          projectId: credential.environment.project.id,
                          envId: credential.environment.id,
                          tab: "credentials",
                        })
                      }
                    >
                      مدیریت کلید
                      <ArrowLeft className="size-3" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
