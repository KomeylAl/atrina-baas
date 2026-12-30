"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bell,
  BookOpen,
  Boxes,
  Building2,
  ChevronLeft,
  KeyRound,
  Layers,
  LogOut,
  Menu,
  Package,
  Search,
  Settings,
  ShieldCheck,
  User2,
} from "lucide-react";
import { useAuth } from "@/stores/auth-store";
import { useDashboardInsights } from "@/hooks/use-dashboard-insights";
import { timeAgo } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import type { View } from "@/lib/dashboard/routes";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const TITLES: Record<
  string,
  { title: string; icon: React.ComponentType<{ className?: string }> }
> = {
  overview: { title: "نمای کلی", icon: Boxes },
  organizations: { title: "سازمان‌ها", icon: Building2 },
  projects: { title: "پروژه‌ها", icon: Layers },
  "project-detail": { title: "جزئیات پروژه", icon: Layers },
  credentials: { title: "کلیدهای API", icon: KeyRound },
  "sdk-center": { title: "مرکز SDK", icon: Package },
  "audit-logs": { title: "گزارش ممیزی", icon: ShieldCheck },
  usage: { title: "استفاده", icon: Activity },
  settings: { title: "تنظیمات", icon: Settings },
};

const ROLE_LABELS: Record<string, string> = {
  owner: "مالک",
  admin: "مدیر",
  developer: "توسعه‌دهنده",
  billing: "مالی",
  viewer: "مشاهده‌گر",
  member: "عضو",
};

export function Topbar({
  view,
  onNavigate,
  activeOrgId,
  onLogout,
  onOpenMenu,
  onOpenCommand,
}: {
  view: View;
  onNavigate: (v: View) => void;
  activeOrgId: string | null;
  onLogout: () => void;
  onOpenMenu: () => void;
  onOpenCommand: () => void;
}) {
  const user = useAuth((s) => s.user);
  const { data, isLoading, isError } = useDashboardInsights();
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const key = view.name;
  const meta = TITLES[key] ?? TITLES.overview;
  const recentLogs = data?.auditLogs?.slice(0, 5) ?? [];
  const membership = user?.memberships.find(
    (m) => m.organization.id === activeOrgId
  );
  const initials =
    user?.displayName?.trim()?.charAt(0) ?? user?.email?.charAt(0).toUpperCase() ?? "?";

  return (
    <header className="sticky top-0 z-30 flex h-[68px] shrink-0 items-center justify-between gap-3 border-b border-border/70 bg-background/75 px-4 backdrop-blur-xl lg:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onOpenMenu}
          className="md:hidden"
          aria-label="باز کردن منو"
        >
          <Menu className="size-4" />
        </Button>

        <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
          <span className="flex items-center gap-1.5">
            <Building2 className="size-3.5" />
            <span className="max-w-28 truncate">
              {membership?.organization.name ?? "Atrina"}
            </span>
          </span>
          <ChevronLeft className="size-3.5 opacity-50" />
        </div>

        <div className="flex min-w-0 items-center gap-2">
          <span className="hidden size-7 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-primary sm:flex">
            <meta.icon className="size-3.5" />
          </span>
          <h2 className="truncate text-[13px] font-semibold text-foreground">
            {meta.title}
          </h2>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <div
          className={cn(
            "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium lg:flex",
            isError
              ? "border-destructive/25 bg-destructive/8 text-destructive"
              : isLoading
                ? "border-warning/25 bg-warning/8 text-warning"
                : "border-success/20 bg-success/8 text-success"
          )}
        >
          <span className="relative flex size-1.5">
            <span
              className={cn(
                "absolute inline-flex size-full animate-ping rounded-full opacity-70",
                isError ? "bg-destructive" : isLoading ? "bg-warning" : "bg-success"
              )}
            />
            <span
              className={cn(
                "relative inline-flex size-1.5 rounded-full",
                isError ? "bg-destructive" : isLoading ? "bg-warning" : "bg-success"
              )}
            />
          </span>
          {isError ? "قطع ارتباط" : isLoading ? "در حال همگام‌سازی" : "سرویس پایدار"}
        </div>

        <button
          type="button"
          onClick={onOpenCommand}
          className="group hidden h-9 w-[248px] items-center justify-between gap-2 rounded-lg border border-border/70 bg-card/45 px-3 text-right text-xs text-muted-foreground shadow-[0_1px_0_0_oklch(1_0_0/0.03)_inset] transition-colors hover:border-primary/30 hover:bg-card/70 hover:text-foreground lg:flex"
        >
          <span className="flex items-center gap-2">
            <Search className="size-3.5" />
            جستجو در داشبورد…
          </span>
          <span className="flex items-center gap-1">
            <kbd className="rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
              Ctrl
            </kbd>
            <kbd className="rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
              K
            </kbd>
          </span>
        </button>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onOpenCommand}
          className="lg:hidden"
          aria-label="جستجو"
        >
          <Search className="size-4" />
        </Button>

        <ThemeToggle />

        <DropdownMenu open={notificationsOpen} onOpenChange={setNotificationsOpen}>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="relative"
              aria-label="اعلان‌ها"
            >
              <Bell className="size-4" />
              {recentLogs.length > 0 ? (
                <span className="absolute end-1.5 top-1.5 size-1.5 rounded-full bg-primary ring-2 ring-background" />
              ) : null}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[320px] p-0">
            <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
              <div>
                <div className="text-sm font-semibold">فعالیت‌های اخیر</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  آخرین رویدادهای حساب شما
                </div>
              </div>
              <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[10px] font-medium text-primary">
                {recentLogs.length}
              </span>
            </div>
            <div className="max-h-[280px] overflow-y-auto p-1.5">
              {recentLogs.length === 0 ? (
                <div className="px-3 py-6 text-center text-xs text-muted-foreground">
                  هنوز رویدادی ثبت نشده است.
                </div>
              ) : (
                recentLogs.map((log) => (
                  <DropdownMenuItem
                    key={log.id}
                    className="items-start gap-2.5 py-2.5"
                    onClick={() => {
                      setNotificationsOpen(false);
                      onNavigate({ name: "audit-logs" });
                    }}
                  >
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Activity className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[11px] text-foreground" dir="ltr">
                        {log.action}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <span>{timeAgo(log.createdAt)}</span>
                        <span className="size-0.5 rounded-full bg-muted-foreground/60" />
                        <span className="truncate">{log.actor?.email ?? "system"}</span>
                      </span>
                    </span>
                  </DropdownMenuItem>
                ))
              )}
            </div>
            <div className="border-t border-border/60 p-1.5">
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-xs"
                onClick={() => {
                  setNotificationsOpen(false);
                  onNavigate({ name: "audit-logs" });
                }}
              >
                مشاهده همه رویدادها
                <ChevronLeft className="size-3.5" />
              </Button>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="mx-1 hidden h-6 w-px bg-border/70 sm:block" />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-2 rounded-lg p-1 ps-2 text-right transition-colors hover:bg-accent/60"
            >
              <div className="hidden min-w-0 sm:block">
                <div className="max-w-28 truncate text-[12px] font-medium">
                  {user?.displayName ?? "حساب من"}
                </div>
                <div className="max-w-28 truncate text-[10px] text-muted-foreground">
                  {ROLE_LABELS[membership?.role ?? ""] ?? "عضو"}
                </div>
              </div>
              <div className="brand-gradient flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ring-2 ring-primary/15 ring-offset-2 ring-offset-background">
                {initials}
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[240px]">
            <DropdownMenuLabel className="space-y-0.5">
              <div className="text-sm font-semibold text-foreground">
                {user?.displayName ?? "بدون نام"}
              </div>
              <div className="truncate text-[10.5px] font-normal text-muted-foreground" dir="ltr">
                {user?.email}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onNavigate({ name: "settings" })}
              className="gap-2 text-[13px]"
            >
              <User2 className="size-3.5" />
              پروفایل و تنظیمات
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="gap-2 text-[13px]">
              <Link href="/docs">
                <BookOpen className="size-3.5" />
                مستندات
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onNavigate({ name: "organizations" })}
              className="gap-2 text-[13px]"
            >
              <Building2 className="size-3.5" />
              سازمان‌ها
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={onLogout}
              className="gap-2 text-[13px]"
            >
              <LogOut className="size-3.5" />
              خروج از حساب
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
