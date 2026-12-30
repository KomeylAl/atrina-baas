"use client";

import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/utils/format";
import { TrendingDown, TrendingUp } from "lucide-react";
import type { ComponentType } from "react";

type Accent = "primary" | "info" | "success" | "warning" | "destructive" | "neutral";

const ACCENTS: Record<Accent, { tile: string; glow: string; line: string }> = {
  primary: {
    tile: "border-primary/25 bg-primary/12 text-primary",
    glow: "oklch(0.62 0.23 296 / 0.28)",
    line: "oklch(0.68 0.22 296)",
  },
  info: {
    tile: "border-info/25 bg-info/12 text-info",
    glow: "oklch(0.66 0.16 225 / 0.24)",
    line: "oklch(0.72 0.15 225)",
  },
  success: {
    tile: "border-success/25 bg-success/12 text-success",
    glow: "oklch(0.66 0.18 152 / 0.24)",
    line: "oklch(0.72 0.18 152)",
  },
  warning: {
    tile: "border-warning/25 bg-warning/12 text-warning",
    glow: "oklch(0.78 0.16 80 / 0.24)",
    line: "oklch(0.82 0.16 80)",
  },
  destructive: {
    tile: "border-destructive/25 bg-destructive/12 text-destructive",
    glow: "oklch(0.64 0.21 25 / 0.24)",
    line: "oklch(0.7 0.2 25)",
  },
  neutral: {
    tile: "border-border bg-muted/60 text-muted-foreground",
    glow: "oklch(0.6 0.02 285 / 0.2)",
    line: "oklch(0.62 0.02 285)",
  },
};

export function Sparkline({
  data,
  color,
  className,
}: {
  data: number[];
  color: string;
  className?: string;
}) {
  if (!data.length) return null;
  const width = 120;
  const height = 38;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const points = data.map((value, index) => {
    const x = (index / Math.max(data.length - 1, 1)) * width;
    const y = height - ((value - min) / range) * (height - 6) - 3;
    return [x, y] as const;
  });
  const path = points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");
  const area = `${path} L${width},${height} L0,${height} Z`;
  const id = `spark-${color.replace(/[^a-z0-9]/gi, "")}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cn("h-9 w-28 overflow-visible", className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "primary",
  trend,
  sparkline,
  loading = false,
  onClick,
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: ComponentType<{ className?: string }>;
  accent?: Accent;
  trend?: { value: string; direction?: "up" | "down" | "flat"; label?: string };
  sparkline?: number[];
  loading?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const tone = ACCENTS[accent];
  const Wrapper = onClick ? "button" : "div";

  return (
    <Wrapper
      onClick={onClick}
      className={cn(
        "surface-card group relative overflow-hidden rounded-2xl p-5 text-right",
        onClick && "surface-interactive cursor-pointer",
        className
      )}
    >
      <div
        className="pointer-events-none absolute -left-10 -top-12 size-36 rounded-full opacity-60 blur-3xl transition-opacity duration-500 group-hover:opacity-90"
        style={{ background: `radial-gradient(circle, ${tone.glow} 0%, transparent 70%)` }}
        aria-hidden
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[12.5px] font-medium text-muted-foreground">{label}</div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <div
              className={cn(
                "font-bold leading-none tracking-tight",
                typeof value === "number" ? "numeric text-[30px]" : "text-[19px] leading-tight"
              )}
            >
              {loading ? (
                <span className="inline-block h-8 w-14 animate-pulse rounded-md bg-muted/70" />
              ) : typeof value === "number" ? (
                formatNumber(value)
              ) : (
                value
              )}
            </div>
          </div>
        </div>
        <div
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-xl border shadow-[0_1px_0_0_oklch(1_0_0/0.06)_inset]",
            tone.tile
          )}
        >
          <Icon className="size-[18px]" />
        </div>
      </div>
      <div className="relative mt-4 flex items-end justify-between gap-2">
        <div className="min-w-0">
          {trend ? (
            <div
              className={cn(
                "flex items-center gap-1 text-[11.5px] font-medium",
                trend.direction === "down"
                  ? "text-destructive"
                  : trend.direction === "flat"
                    ? "text-muted-foreground"
                    : "text-success"
              )}
            >
              {trend.direction === "down" ? (
                <TrendingDown className="size-3.5" />
              ) : trend.direction === "flat" ? null : (
                <TrendingUp className="size-3.5" />
              )}
              {trend.value}
              {trend.label ? (
                <span className="font-normal text-muted-foreground">{trend.label}</span>
              ) : null}
            </div>
          ) : hint ? (
            <div className="truncate text-[11.5px] text-muted-foreground">{hint}</div>
          ) : null}
        </div>
        {sparkline?.length ? (
          <Sparkline data={sparkline} color={tone.line} className="opacity-80 transition-opacity group-hover:opacity-100" />
        ) : null}
      </div>
    </Wrapper>
  );
}
