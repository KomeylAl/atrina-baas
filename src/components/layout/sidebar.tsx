"use client";

import { AtrinaWordmark, AtrinaLogo } from "@/components/common/brand";
import {
  Boxes,
  Building2,
  Layers,
  KeyRound,
  ShieldCheck,
  Activity,
  Settings,
  LogOut,
  ChevronsUpDown,
  Package,
  Plus,
  Check,
  LifeBuoy,
  BookOpen,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/stores/auth-store";
import { navIdForView, type View } from "@/lib/dashboard/routes";
import Link from "next/link";

const NAV_GROUPS: Array<{
  label: string;
  items: Array<{ id: View["name"]; label: string; icon: typeof Boxes }>;
}> = [
  {
    label: "فضای کاری",
    items: [
      { id: "overview", label: "نمای کلی", icon: Boxes },
      { id: "organizations", label: "سازمان‌ها", icon: Building2 },
      { id: "projects", label: "پروژه‌ها", icon: Layers },
    ],
  },
  {
    label: "ساخت و توسعه",
    items: [
      { id: "credentials", label: "کلیدهای API", icon: KeyRound },
      { id: "sdk-center", label: "مرکز SDK", icon: Package },
    ],
  },
  {
    label: "پایش",
    items: [
      { id: "usage", label: "استفاده", icon: Activity },
      { id: "audit-logs", label: "گزارش ممیزی", icon: ShieldCheck },
    ],
  },
  {
    label: "حساب",
    items: [{ id: "settings", label: "تنظیمات", icon: Settings }],
  },
];

const ROLE_LABELS: Record<string, string> = {
  owner: "مالک",
  admin: "مدیر",
  developer: "توسعه‌دهنده",
  billing: "مالی",
  viewer: "مشاهده‌گر",
  member: "عضو",
};

export function Sidebar({
  view,
  onNavigate,
  activeOrgId,
  onSelectOrg,
  onLogout,
  mobileOpen,
  onMobileOpenChange,
}: {
  view: View;
  onNavigate: (v: View) => void;
  activeOrgId: string | null;
  onSelectOrg: (id: string) => void;
  onLogout: () => void;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}) {
  return (
    <>
      <aside className="hidden h-full w-[272px] shrink-0 overflow-hidden border-l border-sidebar-border bg-sidebar/85 backdrop-blur-xl md:flex">
        <SidebarContent
          view={view}
          onNavigate={onNavigate}
          activeOrgId={activeOrgId}
          onSelectOrg={onSelectOrg}
          onLogout={onLogout}
        />
      </aside>

      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent
          side="right"
          className="w-[292px] gap-0 border-sidebar-border bg-sidebar p-0 text-sidebar-foreground sm:max-w-[292px]"
        >
          <SheetTitle className="sr-only">منوی داشبورد</SheetTitle>
          <SidebarContent
            mobile
            view={view}
            onNavigate={(next) => {
              onNavigate(next);
              onMobileOpenChange(false);
            }}
            activeOrgId={activeOrgId}
            onSelectOrg={(id) => {
              onSelectOrg(id);
              onMobileOpenChange(false);
            }}
            onLogout={onLogout}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}

function SidebarContent({
  view,
  onNavigate,
  activeOrgId,
  onSelectOrg,
  onLogout,
  mobile = false,
}: {
  view: View;
  onNavigate: (v: View) => void;
  activeOrgId: string | null;
  onSelectOrg: (id: string) => void;
  onLogout: () => void;
  mobile?: boolean;
}) {
  const user = useAuth((s) => s.user);
  if (!user) return null;

  const activeNav = navIdForView(view);
  const activeMembership = user.memberships.find(
    (m) => m.organization.id === activeOrgId
  );
  const initials =
    user.displayName?.trim()?.charAt(0) ??
    user.email.charAt(0).toUpperCase();

  return (
    <div className="flex h-full w-full flex-col">
      <div
        className={cn(
          "flex h-[68px] shrink-0 items-center justify-between border-b border-sidebar-border px-5",
          mobile && "pe-12"
        )}
      >
        <AtrinaWordmark />
        <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[9.5px] font-semibold tracking-wide text-primary">
          v0.2
        </span>
      </div>

      {/* Organization switcher */}
      <div className="shrink-0 border-b border-sidebar-border p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="group flex w-full items-center justify-between gap-2.5 rounded-xl border border-sidebar-border bg-card/35 p-2.5 text-right transition-colors hover:border-primary/25 hover:bg-sidebar-accent/50"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="brand-gradient relative flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white shadow-[0_4px_12px_-4px_oklch(0.55_0.23_296/0.7)]">
                  {activeMembership ? activeMembership.organization.name.charAt(0) : "?"}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">
                    {activeMembership?.organization.name ?? "بدون سازمان"}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                    <span className="size-1.5 rounded-full bg-success" />
                    {ROLE_LABELS[activeMembership?.role ?? ""] ??
                      activeMembership?.role ??
                      "بدون نقش"}
                  </div>
                </div>
              </div>
              <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-[248px]">
            <DropdownMenuLabel className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              سازمان‌های شما
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {user.memberships.map((m) => {
              const active = m.organization.id === activeOrgId;
              return (
                <DropdownMenuItem
                  key={m.organization.id}
                  onClick={() => onSelectOrg(m.organization.id)}
                  className="gap-2.5 py-2"
                >
                  <div className="brand-gradient flex size-7 shrink-0 items-center justify-center rounded-md text-[11px] font-bold text-white">
                    {m.organization.name.charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px]">{m.organization.name}</div>
                    <div className="text-[10.5px] text-muted-foreground">
                      {ROLE_LABELS[m.role] ?? m.role}
                    </div>
                  </div>
                  {active ? <Check className="size-3.5 text-primary" /> : null}
                </DropdownMenuItem>
              );
            })}
            {user.memberships.length === 0 ? (
              <div className="px-2 py-3 text-xs text-muted-foreground">
                هنوز عضو سازمانی نیستید.
              </div>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onNavigate({ name: "organizations" })}
              className="gap-2 text-[13px]"
            >
              <Plus className="size-3.5" />
              مدیریت سازمان‌ها
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Navigation */}
      <nav className="scrollbar-none flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="mb-1.5 px-2.5 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/75">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate({ name: item.id } as View)}
                      className={cn(
                        "group relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-all",
                        isActive
                          ? "bg-gradient-to-l from-primary/18 to-primary/6 font-semibold text-primary shadow-[0_1px_0_0_oklch(1_0_0/0.04)_inset]"
                          : "text-muted-foreground hover:bg-sidebar-accent/45 hover:text-sidebar-foreground"
                      )}
                    >
                      {isActive ? (
                        <span className="absolute inset-y-1.5 start-0 w-[3px] rounded-full bg-primary shadow-[0_0_10px_0_oklch(0.65_0.22_296/0.8)]" />
                      ) : null}
                      <item.icon
                        className={cn(
                          "size-[17px] shrink-0 transition-colors",
                          isActive
                            ? "text-primary"
                            : "text-muted-foreground/80 group-hover:text-sidebar-foreground"
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                      {item.id === "projects" && activeNav === "project-detail" ? (
                        <span className="ms-auto size-1.5 rounded-full bg-primary" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 rounded-xl border border-primary/15 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent p-3">
          <div className="flex items-center gap-2 text-[11.5px] font-semibold text-foreground">
            <Sparkles className="size-3.5 text-primary" />
            شروع سریع
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">
            راهنمای گام‌به‌گام اتصال اولین اپ به پلتفرم.
          </p>
          <Link
            href="/docs"
            className="mt-2 inline-flex items-center gap-1 text-[10.5px] font-medium text-primary hover:underline"
          >
            <BookOpen className="size-3" />
            مطالعه مستندات
          </Link>
        </div>
      </nav>

      {/* User block */}
      <div className="shrink-0 border-t border-sidebar-border p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-2.5 rounded-xl p-2 text-right transition-colors hover:bg-sidebar-accent/50"
            >
              <div className="brand-gradient flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ring-2 ring-primary/20 ring-offset-2 ring-offset-sidebar">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold">
                  {user.displayName ?? "بدون نام"}
                </div>
                <div className="truncate text-[10.5px] text-muted-foreground" dir="ltr">
                  {user.email}
                </div>
              </div>
              <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-[248px]">
            <DropdownMenuLabel className="text-[11px] text-muted-foreground">
              {user.email}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onNavigate({ name: "settings" })}
              className="gap-2 text-[13px]"
            >
              <Settings className="size-3.5" />
              تنظیمات حساب
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="gap-2 text-[13px]">
              <Link href="/docs">
                <LifeBuoy className="size-3.5" />
                مستندات و راهنما
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={onLogout}
              variant="destructive"
              className="gap-2 text-[13px]"
            >
              <LogOut className="size-3.5" />
              خروج از حساب
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="mt-2 flex items-center justify-between px-2 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
              <span className="relative inline-flex size-1.5 rounded-full bg-success" />
            </span>
            پلتفرم آماده است
          </span>
          <AtrinaLogo size={14} className="opacity-40" />
        </div>
      </div>
    </div>
  );
}
