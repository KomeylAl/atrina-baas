"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { useAuth } from "@/stores/auth-store";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { CommandMenu } from "@/components/layout/command-menu";
import { viewFromPath, viewHref, type View } from "@/lib/dashboard/routes";
import { AtrinaLogo } from "@/components/common/brand";
import { Loader2 } from "lucide-react";

const NavigateContext = createContext<(view: View) => void>(() => {});

export function useDashboardNavigate() {
  return useContext(NavigateContext);
}

export function DashboardChrome({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const user = useAuth((s) => s.user);
  const fetchUser = useAuth((s) => s.fetchUser);
  const logout = useAuth((s) => s.logout);
  const reduceMotion = useReducedMotion();

  const [sessionReady, setSessionReady] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchUser().finally(() => {
      if (!cancelled) setSessionReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchUser]);

  const requestedOrg = searchParams.get("org");
  const memberships = user?.memberships.filter((m) => m.status === "active") ?? [];
  const activeOrgId = memberships.some((m) => m.organization.id === requestedOrg)
    ? requestedOrg
    : memberships[0]?.organization.id ?? null;

  useEffect(() => {
    if (!user || !activeOrgId || requestedOrg === activeOrgId) return;
    const sp = new URLSearchParams(searchParams.toString());
    sp.set("org", activeOrgId);
    router.replace(`${pathname}?${sp.toString()}`);
  }, [user, activeOrgId, requestedOrg, pathname, router, searchParams]);

  useEffect(() => {
    if (sessionReady && !user) router.replace("/");
  }, [sessionReady, user, router]);

  const pathView = viewFromPath(pathname);
  const view: View =
    pathView.name === "project-detail"
      ? {
          ...pathView,
          tab: searchParams.get("tab") ?? undefined,
          envId: searchParams.get("env") ?? undefined,
        }
      : pathView;

  function navigate(next: View) {
    setCommandOpen(false);
    router.push(viewHref(next, activeOrgId));
  }

  function selectOrg(id: string) {
    const sp = new URLSearchParams(searchParams.toString());
    sp.set("org", id);
    router.replace(`${pathname}?${sp.toString()}`);
  }

  async function handleLogout() {
    await logout();
    router.replace("/");
  }

  if (!user) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="relative flex size-14 items-center justify-center">
            <div className="absolute inset-0 animate-pulse rounded-2xl bg-primary/20 blur-xl" />
            <AtrinaLogo size={44} className="animate-float" />
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            {sessionReady ? "در حال انتقال به ورود…" : "در حال آماده‌سازی فضای کاری…"}
          </div>
        </div>
      </div>
    );
  }

  return (
    <NavigateContext.Provider value={navigate}>
      <a
        href="#dashboard-scroll"
        className="sr-only focus:not-sr-only focus:fixed focus:end-4 focus:top-3 focus:z-50 focus:rounded-lg focus:border focus:border-primary/30 focus:bg-card focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-foreground focus:shadow-xl"
      >
        پرش به محتوای اصلی
      </a>
      <div className="flex h-svh overflow-hidden bg-background">
        <div
          className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[420px] opacity-70"
          style={{
            background:
              "radial-gradient(60rem 24rem at 78% -8%, oklch(0.62 0.24 296 / 0.16), transparent 70%)",
          }}
          aria-hidden
        />
        <Sidebar
          view={view}
          onNavigate={navigate}
          activeOrgId={activeOrgId}
          onSelectOrg={selectOrg}
          onLogout={handleLogout}
          mobileOpen={mobileOpen}
          onMobileOpenChange={setMobileOpen}
        />
        <div className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col">
          <Topbar
            view={view}
            onNavigate={navigate}
            activeOrgId={activeOrgId}
            onLogout={handleLogout}
            onOpenMenu={() => setMobileOpen(true)}
            onOpenCommand={() => setCommandOpen(true)}
          />
          <main className="min-h-0 flex-1 overflow-y-auto" id="dashboard-scroll">
            <motion.div
              key={pathname}
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
              className="min-h-full"
            >
              {children}
            </motion.div>
          </main>
        </div>

        <CommandMenu
          open={commandOpen}
          onOpenChange={setCommandOpen}
          onNavigate={navigate}
          activeOrgId={activeOrgId}
          onSelectOrg={selectOrg}
          onLogout={handleLogout}
        />
      </div>
    </NavigateContext.Provider>
  );
}
