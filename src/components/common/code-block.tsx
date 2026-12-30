"use client";

import { cn } from "@/lib/utils";
import { CopyButton } from "@/components/common/copy-button";

export function CodeBlock({
  code,
  label,
  language,
  className,
  maxHeight = "24rem",
}: {
  code: string;
  label?: string;
  language?: string;
  className?: string;
  maxHeight?: string;
}) {
  return (
    <div
      className={cn(
        "group relative overflow-hidden rounded-xl border border-border/70 bg-[oklch(0.155_0.012_285)] text-[oklch(0.9_0.02_285)] shadow-[0_1px_0_0_oklch(1_0_0/0.04)_inset,0_18px_40px_-30px_oklch(0_0_0/0.8)]",
        className
      )}
      dir="ltr"
    >
      <div className="flex h-10 items-center justify-between gap-3 border-b border-white/6 px-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="size-2 rounded-full bg-[oklch(0.68_0.18_25)]/80" />
          <span className="size-2 rounded-full bg-[oklch(0.82_0.16_85)]/80" />
          <span className="size-2 rounded-full bg-[oklch(0.72_0.16_150)]/80" />
          <span className="ms-2 truncate font-mono text-[11px] text-white/45">
            {label ?? language ?? "code"}
          </span>
        </div>
        <CopyButton
          value={code}
          className="text-white/45 hover:bg-white/8 hover:text-white"
        />
      </div>
      <pre
        className="overflow-auto p-4 text-[12.5px] leading-[1.7] text-left font-mono text-[oklch(0.91_0.015_285)]"
        style={{ maxHeight }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
