"use client";

import { useState } from "react";
import {
  Apple,
  Check,
  Code2,
  Download,
  Package,
  Smartphone,
  Sparkles,
  Terminal,
} from "lucide-react";
import { PageHeader } from "@/components/dashboard/widgets/page-header";
import { CodeBlock } from "@/components/common/code-block";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type SDKInfo = {
  id: string;
  name: string;
  shortName: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
  ring: string;
  description: string;
  install: string;
  installLabel: string;
  quickStart: string;
  fileName: string;
  filePath: string;
  fileSize: string;
};

const SDKS: SDKInfo[] = [
  {
    id: "js",
    name: "JavaScript / TypeScript",
    shortName: "JS / TS",
    icon: Code2,
    tone: "border-warning/25 bg-warning/10 text-warning",
    ring: "ring-warning/30 border-warning/45",
    description:
      "SDK کامل برای وب و Node.js با TypeScript types، retry logic و error handling.",
    install: "npm install @atrina/baas-sdk",
    installLabel: "نصب با npm",
    quickStart: `import { Atrina } from "@atrina/baas-sdk";

const atrina = new Atrina({
  baseUrl: "https://api.atrina.io/api/v1",
  apiKey: "atr_pk_production_...",
});

// Signup
const { user, token } = await atrina.auth.signup({
  email: "alice@example.com",
  password: "secret123",
  displayName: "Alice",
});

// Data
const posts = atrina.data.table<{ title: string; body: string }>("posts");
const list = await posts.list({ page: 1, pageSize: 10 });
const post = await posts.create({ title: "Hello", body: "World" });

// Billing
const result = await atrina.billing.verifyPurchase({
  planId: "...",
  purchaseToken: "...",
  storeProductId: "...",
  provider: "cafebazaar",
});`,
    fileName: "sdk-js/",
    filePath: "/download/sdk-js/src/index.ts",
    fileSize: "~8 KB · 6 فایل",
  },
  {
    id: "android",
    name: "Android (Kotlin)",
    shortName: "Android",
    icon: Smartphone,
    tone: "border-success/25 bg-success/10 text-success",
    ring: "ring-success/30 border-success/45",
    description: "SDK کامل برای Android با OkHttp، coroutine-ready و full type safety.",
    install: 'implementation("com.squareup.okhttp3:okhttp:4.12.0")',
    installLabel: "build.gradle — dependencies",
    quickStart: `val atrina = AtrinaClient(
    AtrinaConfig(
        baseUrl = "https://api.atrina.io/api/v1",
        apiKey = "atr_pk_production_..."
    )
)

// Signup
val session = atrina.auth.signup(
    email = "alice@example.com",
    password = "secret123",
    displayName = "Alice"
)

// Data
val posts = atrina.data.table("posts")
val list = posts.list()
val post = posts.create(mapOf("title" to "Hello", "body" to "World"))

// Billing
val result = atrina.billing.verifyPurchase(
    planId = "...",
    purchaseToken = "...",
    storeProductId = "...",
    provider = "cafebazaar"
)`,
    fileName: "atrina-sdk.kt",
    filePath: "/download/atrina-sdk.kt",
    fileSize: "~9 KB · 1 فایل",
  },
  {
    id: "ios",
    name: "iOS (Swift)",
    shortName: "iOS",
    icon: Apple,
    tone: "border-info/25 bg-info/10 text-info",
    ring: "ring-info/30 border-info/45",
    description: "SDK کامل برای iOS 15+ با async/await، URLSession و zero dependencies.",
    install: "// به Package.swift اضافه کنید یا مستقیم کپی کنید",
    installLabel: "نصب",
    quickStart: `let atrina = AtrinaClient(
    config: AtrinaConfig(
        baseUrl: "https://api.atrina.io/api/v1",
        apiKey: "atr_pk_production_..."
    )
)

// Signup
let session = try await atrina.auth.signup(
    email: "alice@example.com",
    password: "secret123",
    displayName: "Alice"
)

// Data
let posts = atrina.data.table("posts")
let list = try await posts.list()
let post = try await posts.create(["title": "Hello", "body": "World"])`,
    fileName: "AtrinaSDK.swift",
    filePath: "/download/AtrinaSDK.swift",
    fileSize: "~11 KB · 1 فایل",
  },
  {
    id: "flutter",
    name: "Flutter (Dart)",
    shortName: "Flutter",
    icon: Package,
    tone: "border-primary/25 bg-primary/10 text-primary",
    ring: "ring-primary/30 border-primary/45",
    description: "SDK کامل برای Flutter با http package، Future-based و cross-platform.",
    install: "flutter pub add http",
    installLabel: "نصب با pub",
    quickStart: `final atrina = AtrinaClient(
  AtrinaConfig(
    baseUrl: 'https://api.atrina.io/api/v1',
    apiKey: 'atr_pk_production_...',
  ),
);

// Signup
final session = await atrina.auth.signup(
  email: 'alice@example.com',
  password: 'secret123',
  displayName: 'Alice',
);

// Data
final posts = atrina.data.table('posts');
final list = await posts.list();
final post = await posts.create({'title': 'Hello', 'body': 'World'});`,
    fileName: "atrina_sdk.dart",
    filePath: "/download/atrina_sdk.dart",
    fileSize: "~9 KB · 1 فایل",
  },
];

const FEATURES = [
  { module: "Auth (signup / login / logout / me)", js: true, android: true, ios: true, flutter: true },
  { module: "Data (CRUD + pagination)", js: true, android: true, ios: true, flutter: true },
  { module: "Billing (products / verify / subscriptions)", js: true, android: true, ios: true, flutter: true },
  { module: "Storage (upload / download)", js: true, android: true, ios: true, flutter: true },
  { module: "Type-safe generics", js: true, android: true, ios: false, flutter: false },
  { module: "Auto-retry on 5xx", js: true, android: true, ios: true, flutter: true },
  { module: "Timeout configuration", js: true, android: true, ios: true, flutter: true },
];

export function SdkCenterView() {
  const [activeSdk, setActiveSdk] = useState("js");
  const sdk = SDKS.find((item) => item.id === activeSdk) ?? SDKS[0];

  function download(path: string, name: string) {
    const anchor = document.createElement("a");
    anchor.href = path;
    anchor.download = name;
    anchor.click();
    toast.success("دانلود آغاز شد");
  }

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        eyebrow="Develop"
        title="مرکز SDK"
        description="با SDK رسمی آترینا، در چند دقیقه احراز هویت، داده، پرداخت و ذخیره‌سازی را به اپ خود اضافه کنید."
        icon={Package}
        actions={
          <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/10 px-3 text-[11px] font-medium text-primary">
            <Sparkles className="size-3.5" />
            ۴ SDK رسمی
          </span>
        }
      />

      {/* SDK selector */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {SDKS.map((item) => {
          const active = item.id === activeSdk;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSdk(item.id)}
              className={cn(
                "surface-card group relative overflow-hidden rounded-2xl p-4 text-right transition-all",
                active
                  ? cn("ring-1", item.ring)
                  : "hover:border-primary/25 hover:-translate-y-0.5"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className={cn("flex size-10 items-center justify-center rounded-xl border", item.tone)}>
                  <item.icon className="size-5" />
                </span>
                {active ? (
                  <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="size-3" />
                  </span>
                ) : (
                  <span className="text-[9px] font-medium text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
                    انتخاب
                  </span>
                )}
              </div>
              <div className="mt-3">
                <div className="text-[13px] font-semibold">{item.name}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                  <span className="font-mono" dir="ltr">{item.fileName}</span>
                  <span className="size-0.5 rounded-full bg-muted-foreground/60" />
                  {item.fileSize}
                </div>
              </div>
              <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                {item.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Selected SDK */}
      <div className="surface-card overflow-hidden rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-border/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className={cn("flex size-10 items-center justify-center rounded-xl border", sdk.tone)}>
              <sdk.icon className="size-5" />
            </span>
            <div>
              <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
                {sdk.name}
                <span className="rounded-full border border-success/25 bg-success/10 px-1.5 py-0.5 text-[9px] font-medium text-success">
                  پایدار
                </span>
              </h2>
              <p className="mt-0.5 text-[11.5px] text-muted-foreground">{sdk.description}</p>
            </div>
          </div>
          <Button className="gap-2" onClick={() => download(sdk.filePath, sdk.fileName)}>
            <Download className="size-4" />
            دانلود {sdk.fileName}
          </Button>
        </div>

        <div className="grid gap-5 p-5 xl:grid-cols-2">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Terminal className="size-3.5" />
                {sdk.installLabel}
              </span>
            </div>
            <CodeBlock
              code={sdk.install}
              label={sdk.installLabel}
              maxHeight="8rem"
            />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Code2 className="size-3.5" />
                Quick Start
              </span>
              <span className="text-[10px] text-muted-foreground">۴ گام تا اولین درخواست</span>
            </div>
            <CodeBlock
              code={sdk.quickStart}
              label={`${sdk.shortName} quick start`}
              maxHeight="22rem"
            />
          </div>
        </div>
      </div>

      {/* Feature matrix */}
      <div className="surface-card overflow-hidden rounded-2xl">
        <div className="border-b border-border/60 px-5 py-4">
          <h3 className="text-[15px] font-semibold tracking-tight">پشتیبانی ماژول‌ها</h3>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            تمام SDKها از ماژول‌های اصلی پلتفرم پشتیبانی می‌کنند.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead>
              <tr className="border-b border-border/60 text-[10.5px] text-muted-foreground">
                <th className="px-5 py-3 text-right font-medium">ماژول</th>
                {SDKS.map((item) => (
                  <th key={item.id} className="px-4 py-3 text-center font-medium">
                    {item.shortName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {FEATURES.map((row) => (
                <tr key={row.module} className="transition-colors hover:bg-accent/30">
                  <td className="px-5 py-3 text-[12px]">{row.module}</td>
                  {(["js", "android", "ios", "flutter"] as const).map((key) => (
                    <td key={key} className="px-4 py-3 text-center">
                      {row[key] ? (
                        <span className="mx-auto flex size-5 items-center justify-center rounded-full bg-success/12 text-success">
                          <Check className="size-3" />
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted-foreground/60">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
