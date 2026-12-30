"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import {
  Bell,
  Building2,
  Check,
  Copy,
  Laptop,
  Loader2,
  LogOut,
  Pencil,
  Mail,
  Moon,
  Palette,
  ShieldCheck,
  Sun,
  User2,
  Fingerprint,
} from "lucide-react";
import { PageHeader } from "@/components/dashboard/widgets/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/stores/auth-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const ROLE_LABELS: Record<string, string> = {
  owner: "مالک",
  admin: "مدیر",
  developer: "توسعه‌دهنده",
  billing: "مالی",
  viewer: "مشاهده‌گر",
  member: "عضو",
};

const NOTIFICATION_PREFS = [
  {
    id: "security",
    title: "هشدارهای امنیتی",
    description: "ورود جدید، ابطال کلید و تغییرات حساس",
    defaultOn: true,
  },
  {
    id: "quota",
    title: "هشدار سهمیه",
    description: "زمانی که مصرف به ۸۰٪ سهمیه می‌رسد",
    defaultOn: true,
  },
  {
    id: "billing",
    title: "رویدادهای پرداخت",
    description: "خرید جدید، تمدید و اشتراک‌های در حال انقضا",
    defaultOn: false,
  },
  {
    id: "weekly",
    title: "گزارش هفتگی",
    description: "خلاصه ترافیک و فعالیت‌های تیم",
    defaultOn: false,
  },
] as const;

const PREFS_KEY = "atrina-notification-prefs";
const prefsListeners = new Set<() => void>();

function subscribePrefs(listener: () => void) {
  prefsListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    prefsListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getPrefsSnapshot() {
  try {
    return localStorage.getItem(PREFS_KEY) ?? "";
  } catch {
    return "";
  }
}

function persistPrefs(next: Record<string, boolean>) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  prefsListeners.forEach((listener) => listener());
}

const subscribeMounted = () => () => {};

export function SettingsView() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const fetchUser = useAuth((s) => s.fetchUser);
  const { resolvedTheme, setTheme } = useTheme();
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const mounted = useSyncExternalStore(
    subscribeMounted,
    () => true,
    () => false
  );
  const storedPrefs = useSyncExternalStore(
    subscribePrefs,
    getPrefsSnapshot,
    () => ""
  );
  const prefs = useMemo<Record<string, boolean>>(() => {
    const defaults = Object.fromEntries(
      NOTIFICATION_PREFS.map((item) => [item.id, item.defaultOn])
    );
    if (!storedPrefs) return defaults;
    try {
      return { ...defaults, ...JSON.parse(storedPrefs) };
    } catch {
      return defaults;
    }
  }, [storedPrefs]);

  if (!user) return null;

  const initials =
    user.displayName?.trim()?.charAt(0) ?? user.email.charAt(0).toUpperCase();
  const dark = !mounted || resolvedTheme !== "light";

  function togglePref(id: string, value: boolean) {
    persistPrefs({ ...prefs, [id]: value });
  }

  function openEditProfile() {
    setDisplayName(user?.displayName ?? "");
    setEditProfileOpen(true);
  }

  async function handleSaveProfile() {
    if (savingProfile) return;
    if (displayName.trim().length < 1) {
      toast.error("نام نمایشی نمی‌تواند خالی باشد");
      return;
    }
    setSavingProfile(true);
    try {
      const response = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      const json = await response.json();
      if (!response.ok) {
        toast.error(json.error?.message ?? "ذخیره پروفایل ناموفق بود");
        return;
      }
      toast.success("پروفایل ذخیره شد");
      setEditProfileOpen(false);
      await fetchUser();
    } finally {
      setSavingProfile(false);
    }
  }

  async function copyAccountId() {
    try {
      await navigator.clipboard.writeText(user!.id);
      toast.success("شناسه حساب کپی شد");
    } catch {
      toast.error("کپی انجام نشد");
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        eyebrow="Account"
        title="تنظیمات"
        description="پروفایل، سازمان‌ها، ظاهر داشبورد و ترجیحات اعلان‌های خود را مدیریت کنید."
        icon={User2}
      />

      {/* Identity banner */}
      <div className="surface-card relative overflow-hidden rounded-2xl p-5 sm:p-6">
        <div
          className="pointer-events-none absolute -left-20 -top-24 size-64 rounded-full opacity-60 blur-3xl"
          style={{
            background:
              "radial-gradient(circle, oklch(0.64 0.23 296 / 0.25) 0%, transparent 70%)",
          }}
          aria-hidden
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="brand-gradient flex size-16 items-center justify-center rounded-2xl text-2xl font-bold text-white shadow-[0_16px_40px_-20px_oklch(0.55_0.23_296/0.9)] ring-4 ring-primary/10">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight">
                  {user.displayName ?? "بدون نام"}
                </h2>
                <StatusBadge value={user.status} />
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                <Mail className="size-3.5" />
                <span dir="ltr">{user.email}</span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className="flex items-center gap-1 rounded-md border border-border/60 bg-card/40 px-2 py-1 font-mono text-[9.5px] text-muted-foreground">
                  <Fingerprint className="size-2.5" />
                  {user.id}
                </span>
                <button
                  type="button"
                  onClick={copyAccountId}
                  className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  aria-label="کپی شناسه حساب"
                >
                  <Copy className="size-3" />
                </button>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-xl border border-border/60 bg-card/40 px-3 py-2 text-center">
              <span className="block text-[10px] text-muted-foreground">سازمان‌ها</span>
              <span className="numeric block text-sm font-bold">{user.memberships.length}</span>
            </span>
            <span className="rounded-xl border border-border/60 bg-card/40 px-3 py-2 text-center">
              <span className="block text-[10px] text-muted-foreground">وضعیت</span>
              <span className="block text-sm font-bold text-success">فعال</span>
            </span>
          </div>
        </div>
      </div>

      <Tabs defaultValue="profile" className="gap-4">
        <TabsList className="h-auto w-full flex-wrap justify-start sm:w-fit">
          <TabsTrigger value="profile" className="gap-1.5">
            <User2 className="size-3.5" />
            پروفایل
          </TabsTrigger>
          <TabsTrigger value="organizations" className="gap-1.5">
            <Building2 className="size-3.5" />
            سازمان‌ها
          </TabsTrigger>
          <TabsTrigger value="appearance" className="gap-1.5">
            <Palette className="size-3.5" />
            ظاهر
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-1.5">
            <Bell className="size-3.5" />
            اعلان‌ها
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-4">
          <div className="surface-card rounded-2xl">
            <div className="flex flex-col gap-3 border-b border-border/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[15px] font-semibold tracking-tight">اطلاعات پایه</h3>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  این اطلاعات برای شناسایی حساب شما در پلتفرم استفاده می‌شود.
                </p>
              </div>
              <Button variant="outline" size="sm" className="gap-2" onClick={openEditProfile}>
                <Pencil className="size-3.5" />
                ویرایش نام نمایشی
              </Button>
            </div>
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              {[
                {
                  label: "نام نمایشی",
                  value: user.displayName ?? "—",
                  icon: User2,
                  mono: false,
                },
                { label: "ایمیل", value: user.email, icon: Mail, mono: false },
                { label: "شناسه حساب", value: user.id, icon: Fingerprint, mono: true },
                {
                  label: "وضعیت حساب",
                  value: <StatusBadge value={user.status} />,
                  icon: ShieldCheck,
                  mono: false,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-surface-1/50 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                      <item.icon className="size-3" />
                      {item.label}
                    </div>
                    <div
                      className={cn(
                        "mt-1 truncate text-[12.5px] font-medium",
                        item.mono && "font-mono text-[10.5px] text-muted-foreground"
                      )}
                      dir={item.mono ? "ltr" : undefined}
                    >
                      {item.value}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-border/60 px-5 py-3.5 text-[10.5px] text-muted-foreground">
              برای تغییر رمز عبور یا ایمیل با پشتیبانی پلتفرم تماس بگیرید.
            </div>
          </div>
        </TabsContent>

        <TabsContent value="organizations">
          <div className="surface-card rounded-2xl">
            <div className="flex items-center justify-between border-b border-border/60 px-5 py-4">
              <div>
                <h3 className="text-[15px] font-semibold tracking-tight">عضویت‌های سازمانی</h3>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  نقش و دسترسی شما در هر سازمان
                </p>
              </div>
              <span className="rounded-full bg-muted/60 px-2 py-0.5 text-[10px] text-muted-foreground">
                {user.memberships.length}
              </span>
            </div>
            <div className="space-y-2 p-4">
              {user.memberships.length === 0 ? (
                <p className="px-1 py-6 text-center text-[12px] text-muted-foreground">
                  هنوز عضو سازمانی نیستید.
                </p>
              ) : (
                user.memberships.map((membership) => (
                  <div
                    key={membership.id}
                    className="flex flex-col gap-3 rounded-xl border border-border/60 bg-surface-1/40 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div className="brand-gradient flex size-10 items-center justify-center rounded-lg text-sm font-bold text-white">
                        {membership.organization.name.charAt(0)}
                      </div>
                      <div>
                        <div className="text-[13px] font-semibold">
                          {membership.organization.name}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-muted-foreground" dir="ltr">
                          {membership.organization.slug}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md border border-border/60 bg-card/40 px-2 py-1 text-[10.5px] text-muted-foreground">
                        {ROLE_LABELS[membership.role] ?? membership.role}
                      </span>
                      <StatusBadge value={membership.status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="appearance" className="space-y-4">
          <div className="surface-card rounded-2xl p-5">
            <h3 className="text-[15px] font-semibold tracking-tight">تم داشبورد</h3>
            <p className="mt-1 text-[12px] text-muted-foreground">
              تم موردنظر را انتخاب کنید. تغییر بلافاصله اعمال و ذخیره می‌شود.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={cn(
                  "group relative overflow-hidden rounded-xl border p-3 text-right transition-all",
                  dark
                    ? "border-primary/50 brand-ring"
                    : "border-border/70 hover:border-primary/30"
                )}
              >
                <div className="relative h-24 overflow-hidden rounded-lg border border-white/5 bg-[oklch(0.16_0.014_285)] p-3">
                  <div className="flex items-center gap-2">
                    <div className="size-5 rounded bg-primary/70" />
                    <div className="h-2 w-16 rounded bg-white/20" />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    <div className="h-8 rounded border border-white/5 bg-white/5" />
                    <div className="h-8 rounded border border-white/5 bg-white/5" />
                    <div className="h-8 rounded border border-white/5 bg-white/5" />
                  </div>
                  <div className="absolute -right-4 -top-6 size-16 rounded-full bg-primary/40 blur-2xl" />
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[12.5px] font-medium">
                    <Moon className="size-3.5 text-primary" />
                    تاریک
                  </span>
                  {dark ? <Check className="size-4 text-primary" /> : null}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTheme("light")}
                className={cn(
                  "group relative overflow-hidden rounded-xl border p-3 text-right transition-all",
                  !dark
                    ? "border-primary/50 brand-ring"
                    : "border-border/70 hover:border-primary/30"
                )}
              >
                <div className="relative h-24 overflow-hidden rounded-lg border border-border/60 bg-[oklch(0.985_0.004_290)] p-3">
                  <div className="flex items-center gap-2">
                    <div className="size-5 rounded bg-primary/70" />
                    <div className="h-2 w-16 rounded bg-black/15" />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    <div className="h-8 rounded border border-black/5 bg-white" />
                    <div className="h-8 rounded border border-black/5 bg-white" />
                    <div className="h-8 rounded border border-black/5 bg-white" />
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[12.5px] font-medium">
                    <Sun className="size-3.5 text-warning" />
                    روشن
                  </span>
                  {!dark ? <Check className="size-4 text-primary" /> : null}
                </div>
              </button>
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-border/60 bg-surface-1/50 p-3 text-[10.5px] text-muted-foreground">
              <Laptop className="size-3.5 shrink-0 text-primary/70" />
              تنظیمات تم فقط برای این مرورگر ذخیره می‌شود.
            </div>
          </div>
        </TabsContent>

        <TabsContent value="notifications">
          <div className="surface-card rounded-2xl">
            <div className="border-b border-border/60 px-5 py-4">
              <h3 className="text-[15px] font-semibold tracking-tight">ترجیحات اعلان</h3>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                انتخاب کنید کدام رویدادها باید به شما اطلاع داده شوند.
              </p>
            </div>
            <div className="divide-y divide-border/50">
              {NOTIFICATION_PREFS.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 px-5 py-4"
                >
                  <div>
                    <div className="text-[12.5px] font-medium">{item.title}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {item.description}
                    </div>
                  </div>
                  <Switch
                    checked={prefs[item.id] ?? false}
                    onCheckedChange={(value) => togglePref(item.id, value)}
                    aria-label={item.title}
                  />
                </div>
              ))}
            </div>
            <div className="border-t border-border/60 px-5 py-3 text-[10.5px] text-muted-foreground">
              این ترجیحات به‌صورت محلی ذخیره می‌شوند. اتصال به کانال ایمیل در نسخه‌های بعدی فعال می‌شود.
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={editProfileOpen} onOpenChange={setEditProfileOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ویرایش پروفایل</DialogTitle>
            <DialogDescription>
              نام نمایشی شما در داشبورد و کنار فعالیت‌های ممیزی نمایش داده می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label htmlFor="profile-display-name">نام نمایشی</Label>
              <Input
                id="profile-display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="نام و نام خانوادگی"
                className="mt-1.5"
                autoFocus
                onKeyDown={(event) => {
                  if (event.key === "Enter") handleSaveProfile();
                }}
              />
            </div>
            <div>
              <Label>ایمیل</Label>
              <Input value={user.email} disabled className="mt-1.5 font-mono text-muted-foreground" dir="ltr" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditProfileOpen(false)}>
              انصراف
            </Button>
            <Button onClick={handleSaveProfile} disabled={savingProfile} className="gap-2">
              {savingProfile && <Loader2 className="size-4 animate-spin" />}
              ذخیره
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="surface-card rounded-2xl border-destructive/20 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-[14px] font-semibold">
              <LogOut className="size-4 text-destructive" />
              خروج از حساب
            </div>
            <p className="mt-1 text-[12px] text-muted-foreground">
              جلسه فعلی شما در این مرورگر پایان می‌یابد.
            </p>
          </div>
          <Button variant="destructive" onClick={() => logout()} className="gap-2">
            <LogOut className="size-4" />
            خروج
          </Button>
        </div>
      </div>
    </div>
  );
}
