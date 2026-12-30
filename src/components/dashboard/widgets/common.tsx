"use client";

import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

export function SectionLoading({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      {label ?? "در حال بارگذاری…"}
    </div>
  );
}

export function Shimmer({ className }: { className?: string }) {
  return (
    <div
      className={cn("skeleton rounded-md", className)}
    />
  );
}

export function StatSkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="surface-card rounded-2xl p-5">
          <div className="flex items-start justify-between">
            <div className="space-y-3">
              <Shimmer className="h-3 w-16" />
              <Shimmer className="h-8 w-12" />
            </div>
            <Shimmer className="size-10 rounded-xl" />
          </div>
          <Shimmer className="mt-5 h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="surface-card space-y-3 rounded-2xl p-5">
      <div className="flex items-center gap-3">
        <Shimmer className="size-10 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Shimmer className="h-3.5 w-2/5" />
          <Shimmer className="h-3 w-1/4" />
        </div>
      </div>
      {Array.from({ length: lines }).map((_, i) => (
        <Shimmer key={i} className={cn("h-3", i === 0 ? "w-full" : "w-4/5")} />
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-14 text-center", className)}>
      <div className="relative mb-5 flex size-16 items-center justify-center">
        <div className="absolute inset-0 rounded-2xl border border-primary/20 bg-primary/5" />
        <div className="absolute inset-2 rounded-xl border border-primary/15 bg-primary/10" />
        <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-2xl" aria-hidden />
        <Icon className="relative size-7 text-primary" />
      </div>
      <h3 className="text-base font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function EnvPicker({
  environments,
  value,
  onChange,
  className,
}: {
  environments: Array<{ id: string; name: string }>;
  value: string | null;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-1.5 overflow-x-auto scrollbar-none", className)}>
      {environments.map((e) => (
        <button
          key={e.id}
          type="button"
          onClick={() => onChange(e.id)}
          className={cn(
            "whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-all",
            value === e.id
              ? "border-primary/40 bg-primary/15 text-primary shadow-[0_0_0_3px_oklch(0.62_0.22_296/0.08)]"
              : "border-border/70 bg-card/40 text-muted-foreground hover:border-primary/25 hover:bg-accent/50 hover:text-foreground"
          )}
        >
          {e.name}
        </button>
      ))}
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
        {description ? (
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function MetricBar({
  label,
  value,
  max,
  suffix,
  className,
}: {
  label: ReactNode;
  value: number;
  max: number;
  suffix?: string;
  className?: string;
}) {
  const pct = Math.min(100, Math.round((value / Math.max(max, 1)) * 100));
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate text-muted-foreground">{label}</span>
        <span className="numeric shrink-0 font-medium text-foreground">{suffix}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted/70">
        <div
          className="brand-gradient h-full rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
