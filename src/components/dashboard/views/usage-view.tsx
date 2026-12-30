"use client";

import { useMemo } from "react";
import {
  Activity,
  BarChart3,
  Database,
  Gauge,
  Layers,
  RefreshCw,
  TrendingUp,
  Zap,
} from "lucide-react";
import { PageHeader } from "@/components/dashboard/widgets/page-header";
import { StatCard } from "@/components/dashboard/widgets/stat-card";
import { MetricBar, EmptyState, Shimmer } from "@/components/dashboard/widgets/common";
import { UsageAreaChart } from "@/components/dashboard/widgets/usage-area-chart";
import { Button } from "@/components/ui/button";
import { useDashboardInsights } from "@/hooks/use-dashboard-insights";
import { formatNumber, toPersianDigits } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

const METRIC_LABELS: Record<string, string> = {
  "api.requests": "درخواست‌های API",
  "api.request": "درخواست‌های API",
  "auth.login": "ورود کاربران",
  "auth.signup": "ثبت‌نام کاربران",
  "data.read": "خواندن داده",
  "data.write": "نوشتن داده",
  "storage.upload": "آپلود فایل",
  "storage.download": "دانلود فایل",
  "billing.purchase": "خرید و پرداخت",
  "notification.send": "نوتیفیکیشن ارسالی",
  "webhook.delivery": "تحویل وب‌هوک",
};

function metricLabel(metric: string) {
  return METRIC_LABELS[metric] ?? metric;
}

export function UsageView() {
  const { data, isLoading, isFetching, refetch } = useDashboardInsights();
  const usage = data?.usage;
  const byDay = usage?.byDay ?? [];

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

  const metrics = Object.entries(usage?.byMetric ?? {}).sort((a, b) => b[1] - a[1]);
  const topMetricValue = metrics[0]?.[1] ?? 0;
  const spark = byDay.map((point) => point.value);
  const dailyAverage = Math.round((usage?.total ?? 0) / 30);
  const activeDays = byDay.filter((point) => point.value > 0).length;
  const peak = Math.max(...spark, 0);

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        eyebrow="Observe"
        title="آمار استفاده"
        description="تصویر کامل ترافیک API در ۳۰ روز اخیر؛ تفکیک‌شده بر اساس متریک و پروژه."
        icon={Activity}
        actions={
          <>
            <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/60 bg-card/40 px-3 text-[11px] text-muted-foreground">
              <span className="size-1.5 rounded-full bg-success" />
              ۳۰ روز اخیر
            </span>
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
              به‌روزرسانی
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard
          label="کل درخواست‌ها"
          value={usage?.total ?? 0}
          icon={Zap}
          accent="primary"
          sparkline={spark}
          hint="مجموع ۳۰ روز"
          loading={isLoading}
        />
        <StatCard
          label="میانگین روزانه"
          value={dailyAverage}
          icon={Gauge}
          accent="info"
          hint={`در ${toPersianDigits(activeDays)} روز فعال`}
          loading={isLoading}
        />
        <StatCard
          label="اوج ترافیک"
          value={peak}
          icon={TrendingUp}
          accent="warning"
          hint="بیشترین مقدار یک روز"
          loading={isLoading}
        />
        <StatCard
          label="رویدادهای ثبت‌شده"
          value={usage?.eventCount ?? 0}
          icon={Database}
          accent="success"
          hint={`${formatNumber(metrics.length)} متریک فعال`}
          loading={isLoading}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="surface-card rounded-2xl p-5 sm:p-6 lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">روند ترافیک</h3>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                مجموع درخواست‌های ثبت‌شده در همه پروژه‌ها
              </p>
            </div>
            <div className="rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[10.5px] font-medium text-primary">
              {formatNumber(usage?.total ?? 0)} درخواست
            </div>
          </div>
          <div className="mt-4">
            {isLoading ? (
              <Shimmer className="h-[300px] w-full rounded-xl" />
            ) : (
              <UsageAreaChart data={chartData} height={300} />
            )}
          </div>
        </div>

        <div className="surface-card rounded-2xl p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <BarChart3 className="size-4 text-primary" />
            <h3 className="text-[15px] font-semibold tracking-tight">توزیع متریک‌ها</h3>
          </div>
          <p className="mt-1 text-[12px] text-muted-foreground">
            سهم هر نوع عملیات از کل ترافیک
          </p>

          {isLoading ? (
            <div className="mt-5 space-y-4">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="space-y-2">
                  <Shimmer className="h-3 w-2/5" />
                  <Shimmer className="h-1.5 w-full rounded-full" />
                </div>
              ))}
            </div>
          ) : metrics.length === 0 ? (
            <div className="flex h-[240px] flex-col items-center justify-center text-center">
              <Database className="mb-2 size-7 text-muted-foreground/60" />
              <p className="text-[12px] text-muted-foreground">
                هنوز متریکی ثبت نشده است.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              {metrics.slice(0, 7).map(([metric, value]) => (
                <MetricBar
                  key={metric}
                  label={
                    <span className="flex items-center gap-1.5">
                      <span className="size-1.5 rounded-full bg-primary" />
                      <span className="truncate">{metricLabel(metric)}</span>
                    </span>
                  }
                  value={value}
                  max={topMetricValue}
                  suffix={formatNumber(value)}
                />
              ))}
              <div className="rounded-xl border border-border/60 bg-surface-1/50 p-3 text-[10.5px] leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">نکته:</span> برای کاهش مصرف،
                درخواست‌های تکراری را در سمت کلاینت کش کنید و از کلید publishable برای
                عملیات خواندنی استفاده کنید.
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="surface-card overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-border/60 px-5 py-4">
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight">تفکیک بر اساس پروژه</h3>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              پروژه‌هایی که بیشترین ترافیک را تولید کرده‌اند
            </p>
          </div>
          <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[10px] text-muted-foreground">
            {formatNumber(data?.usage?.byProject.length ?? 0)} پروژه
          </span>
        </div>

        {isLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex items-center gap-4">
                <Shimmer className="h-9 w-9 rounded-lg" />
                <Shimmer className="h-3 w-1/4" />
                <Shimmer className="h-2 flex-1 rounded-full" />
              </div>
            ))}
          </div>
        ) : (usage?.byProject.length ?? 0) === 0 ? (
          <EmptyState
            icon={Layers}
            title="هنوز ترافیکی ثبت نشده"
            description="به‌محض اولین فراخوانی API، آمار هر پروژه در این بخش نمایش داده می‌شود."
          />
        ) : (
          <div className="p-3 sm:p-4">
            <div className="space-y-1">
              {(usage?.byProject ?? []).map((project, index) => {
                const max = usage?.byProject[0]?.value ?? 1;
                return (
                  <div
                    key={project.projectId}
                    className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-accent/35"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-card/40 text-[11px] font-bold text-muted-foreground">
                      {toPersianDigits(index + 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="truncate text-[12.5px] font-medium">
                          {project.name}
                        </span>
                        <span className="numeric text-[11px] text-muted-foreground">
                          {formatNumber(project.value)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted/70">
                        <div
                          className="brand-gradient h-full rounded-full"
                          style={{ width: `${Math.max((project.value / max) * 100, 2)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
