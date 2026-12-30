"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { cn } from "@/lib/utils";

const config = {
  value: {
    label: "درخواست‌ها",
    color: "oklch(0.68 0.22 296)",
  },
} satisfies ChartConfig;

export function UsageAreaChart({
  data,
  height = 260,
  emptyLabel = "هنوز داده‌ای برای نمایش وجود ندارد.",
  className,
}: {
  data: Array<{ label: string; value: number }>;
  height?: number;
  emptyLabel?: string;
  className?: string;
}) {
  if (!data.length || data.every((d) => d.value === 0)) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/70 bg-card/20 text-center",
          className
        )}
        style={{ height }}
      >
        <div className="flex h-10 w-24 items-end justify-center gap-1 opacity-40" aria-hidden>
          {[30, 52, 38, 68, 44, 82, 58].map((h, i) => (
            <span
              key={i}
              className="w-2 rounded-t-sm bg-primary/70"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{emptyLabel}</p>
      </div>
    );
  }

  return (
    <ChartContainer
      config={config}
      className={cn("aspect-auto w-full", className)}
      style={{ height }}
    >
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="usageFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="oklch(0.68 0.22 296)" stopOpacity={0.38} />
            <stop offset="60%" stopColor="oklch(0.68 0.22 296)" stopOpacity={0.1} />
            <stop offset="100%" stopColor="oklch(0.68 0.22 296)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid
          vertical={false}
          strokeDasharray="3 6"
          stroke="oklch(1 0 0 / 0.07)"
        />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={10}
          minTickGap={24}
          className="text-[10px]"
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={38}
          tickMargin={4}
          className="text-[10px]"
          tickFormatter={(v: number) =>
            new Intl.NumberFormat("fa-IR", { notation: "compact" }).format(v)
          }
        />
        <ChartTooltip
          cursor={{ stroke: "oklch(0.68 0.22 296 / 0.35)", strokeWidth: 1 }}
          content={<ChartTooltipContent indicator="line" />}
        />
        <Area
          type="monotone"
          dataKey="value"
          stroke="oklch(0.72 0.22 296)"
          strokeWidth={2.2}
          fill="url(#usageFill)"
          activeDot={{ r: 4, strokeWidth: 2, stroke: "oklch(0.18 0.02 285)" }}
        />
      </AreaChart>
    </ChartContainer>
  );
}
