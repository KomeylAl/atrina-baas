"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AtrinaLogo } from "@/components/common/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

export function ResetPasswordScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [token, setToken] = useState(params.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (password.length < 8) {
      toast.error("رمز عبور باید حداقل ۸ کاراکتر باشد.");
      return;
    }
    if (password !== confirm) {
      toast.error("تکرار رمز عبور مطابقت ندارد.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/password/reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), resetToken: token.trim(), newPassword: password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message ?? "بازنشانی رمز عبور ناموفق بود");
        return;
      }
      toast.success("رمز عبور شما تغییر کرد. دوباره وارد شوید.");
      router.push("/?view=login");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10 relative">
      <div className="absolute inset-0 grid-bg opacity-30 pointer-events-none" />
      <div className="relative w-full max-w-md rounded-2xl border border-border/70 bg-card/60 p-6 sm:p-8 backdrop-blur">
        <div className="mb-6 flex flex-col items-center text-center">
          <AtrinaLogo size={44} />
          <h1 className="mt-3 text-xl font-bold">تعیین رمز عبور جدید</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            ایمیل، توکن دریافتی و رمز عبور جدید خود را وارد کنید.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="reset-email">ایمیل</Label>
            <Input
              id="reset-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="mt-1.5 bg-card/40"
              autoComplete="email"
            />
          </div>
          <div>
            <Label htmlFor="reset-token">توکن بازنشانی</Label>
            <Input
              id="reset-token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              required
              className="mt-1.5 bg-card/40 font-mono text-xs"
              dir="ltr"
            />
          </div>
          <div>
            <Label htmlFor="reset-password">رمز عبور جدید</Label>
            <Input
              id="reset-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              className="mt-1.5 bg-card/40"
              autoComplete="new-password"
            />
          </div>
          <div>
            <Label htmlFor="reset-confirm">تکرار رمز عبور جدید</Label>
            <Input
              id="reset-confirm"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={8}
              className="mt-1.5 bg-card/40"
              autoComplete="new-password"
            />
          </div>
          <Button type="submit" size="lg" className="w-full gap-2" disabled={submitting}>
            {submitting && <Loader2 className="size-4 animate-spin" />}
            تغییر رمز عبور
          </Button>
        </form>
        <p className="mt-5 text-center text-sm text-muted-foreground">
          <button
            type="button"
            onClick={() => router.push("/?view=login")}
            className="text-primary hover:underline font-medium"
          >
            بازگشت به صفحه ورود
          </button>
        </p>
      </div>
    </div>
  );
}
