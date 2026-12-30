"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function CopyButton({
  value,
  label,
  successMessage = "در کلیپ‌بورد کپی شد",
  className,
  size = "icon-sm",
  variant = "ghost",
}: {
  value: string;
  label?: string;
  successMessage?: string;
  className?: string;
  size?: "icon-sm" | "sm";
  variant?: "ghost" | "outline";
}) {
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);

  async function copy() {
    if (pending) return;
    setPending(true);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(successMessage);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("کپی انجام نشد. دستی انتخاب کنید.");
    } finally {
      setPending(false);
    }
  }

  const Icon = copied ? Check : Copy;

  if (label) {
    return (
      <button
        type="button"
        onClick={copy}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors",
          variant === "ghost"
            ? "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
            : "border-border/70 bg-card/40 text-muted-foreground hover:border-primary/30 hover:text-foreground",
          className
        )}
      >
        <Icon className={cn("size-3.5", copied && "text-success")} />
        {copied ? "کپی شد" : label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label="کپی"
      title="کپی"
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        variant === "outline" && "border-border/70 bg-card/40",
        className
      )}
    >
      <Icon className={cn("size-3.5", copied && "text-success")} />
    </button>
  );
}
