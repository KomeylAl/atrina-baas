"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Activity,
  Boxes,
  Building2,
  BookOpen,
  Check,
  KeyRound,
  Layers,
  LogOut,
  Moon,
  Package,
  Search,
  Settings,
  ShieldCheck,
  Sun,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useAuth } from "@/stores/auth-store";
import { useDashboardInsights } from "@/hooks/use-dashboard-insights";
import type { View } from "@/lib/dashboard/routes";

const NAV_ACTIONS = [
  { name: "overview", label: "نمای کلی", icon: Boxes },
  { name: "organizations", label: "سازمان‌ها", icon: Building2 },
  { name: "projects", label: "پروژه‌ها", icon: Layers },
  { name: "credentials", label: "کلیدهای API", icon: KeyRound },
  { name: "sdk-center", label: "مرکز SDK", icon: Package },
  { name: "usage", label: "استفاده", icon: Activity },
  { name: "audit-logs", label: "گزارش ممیزی", icon: ShieldCheck },
  { name: "settings", label: "تنظیمات", icon: Settings },
] as const;

const ROLE_LABELS: Record<string, string> = {
  owner: "مالک",
  admin: "مدیر",
  developer: "توسعه‌دهنده",
  billing: "مالی",
  viewer: "مشاهده‌گر",
  member: "عضو",
};

export function CommandMenu({
  open,
  onOpenChange,
  onNavigate,
  activeOrgId,
  onSelectOrg,
  onLogout,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (view: View) => void;
  activeOrgId: string | null;
  onSelectOrg: (id: string) => void;
  onLogout: () => void;
}) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const user = useAuth((s) => s.user);
  const { data } = useDashboardInsights();
  const projects = useMemo(() => data?.projects?.slice(0, 8) ?? [], [data]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenChange, open]);

  function run(action: () => void) {
    onOpenChange(false);
    // Defer so Radix can restore focus before navigation.
    requestAnimationFrame(action);
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="جستجو و دستورات"
      description="پیمایش سریع بین بخش‌های داشبورد"
      className="sm:max-w-xl"
    >
      <CommandInput placeholder="جستجو در بخش‌ها، پروژه‌ها و سازمان‌ها…" />
      <CommandList className="max-h-[380px]">
        <CommandEmpty>نتیجه‌ای پیدا نشد.</CommandEmpty>

        <CommandGroup heading="پیمایش">
          {NAV_ACTIONS.map((item) => (
            <CommandItem
              key={item.name}
              value={`${item.label} ${item.name}`}
              onSelect={() => run(() => onNavigate({ name: item.name } as View))}
            >
              <item.icon className="text-muted-foreground" />
              <span>{item.label}</span>
            </CommandItem>
          ))}
        </CommandGroup>

        {projects.length > 0 ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="پروژه‌ها">
              {projects.map((project) => (
                <CommandItem
                  key={project.id}
                  value={`${project.name} ${project.slug}`}
                  onSelect={() =>
                    run(() =>
                      onNavigate({ name: "project-detail", projectId: project.id })
                    )
                  }
                >
                  <Layers className="text-info" />
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                    <span className="truncate">{project.name}</span>
                    <span className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                      {project.slug}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}

        {user?.memberships?.length ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="سازمان‌ها">
              {user.memberships.map((membership) => (
                <CommandItem
                  key={membership.organization.id}
                  value={`${membership.organization.name} ${membership.organization.slug}`}
                  onSelect={() => run(() => onSelectOrg(membership.organization.id))}
                >
                  <Building2 className="text-primary" />
                  <span className="flex-1 truncate">{membership.organization.name}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {ROLE_LABELS[membership.role] ?? membership.role}
                  </span>
                  {activeOrgId === membership.organization.id ? (
                    <Check className="text-primary" />
                  ) : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}

        <CommandSeparator />
        <CommandGroup heading="عملیات">
          <CommandItem
            value="theme appearance dark light"
            onSelect={() =>
              run(() => setTheme(resolvedTheme === "light" ? "dark" : "light"))
            }
          >
            {resolvedTheme === "light" ? (
              <Moon className="text-muted-foreground" />
            ) : (
              <Sun className="text-muted-foreground" />
            )}
            <span>تغییر تم روشن / تاریک</span>
          </CommandItem>
          <CommandItem
            value="docs documentation guide"
            onSelect={() => run(() => router.push("/docs"))}
          >
            <BookOpen className="text-muted-foreground" />
            <span>مستندات پلتفرم</span>
          </CommandItem>
          <CommandItem
            value="logout sign out"
            onSelect={() => run(onLogout)}
            className="text-destructive data-[selected=true]:bg-destructive/10 data-[selected=true]:text-destructive"
          >
            <LogOut />
            <span>خروج از حساب</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
      <div className="flex items-center justify-between border-t border-border/60 px-3 py-2 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-2">
          <Search className="size-3" />
          جستجوی سریع
        </span>
        <span className="flex items-center gap-1.5">
          <kbd className="rounded border border-border bg-muted/60 px-1 py-0.5 font-mono text-[9px]">
            Ctrl
          </kbd>
          <kbd className="rounded border border-border bg-muted/60 px-1 py-0.5 font-mono text-[9px]">
            K
          </kbd>
        </span>
      </div>
    </CommandDialog>
  );
}
