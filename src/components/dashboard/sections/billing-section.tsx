"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, CreditCard, Trash2, Loader2, Boxes, Gift, X, BookOpen, Pencil, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { SectionLoading, EmptyState, SectionHeader } from "@/components/dashboard/widgets/common";
import { StatusBadge } from "@/components/common/status-badge";
import { formatNumber, formatDateShort, toPersianDigits } from "@/lib/utils/format";
import { useState, type ReactNode } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { CAPABILITY_MATRIX } from "@/lib/billing/providers";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type ProductRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: string;
  plans: Array<{
    id: string;
    code: string;
    name: string;
    billingType: string;
    consumable: boolean;
    billingPeriodUnit: string;
    billingPeriodCount: number;
    price: number;
    currency: string;
    status: string;
    subscriptionsCount: number;
    purchasesCount: number;
    entitlements: Array<{ code: string; name: string; value: unknown }>;
    providerProducts: Array<{
      id: string;
      provider: string;
      storeProductId: string;
      environmentId: string;
      status: string;
    }>;
  }>;
};

type SubscriptionRow = {
  id: string;
  status: string;
  provider: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  user: { id: string; email: string | null; displayName: string | null };
  plan: { code: string; name: string; product: string } | null;
  environment: { id: string; name: string } | null;
  createdAt: string;
};

type ProviderRow = {
  id: string;
  provider: string;
  displayName: string;
  status: string;
  environment: { id: string; name: string };
  createdAt: string;
  mode?: "live" | "simulation";
  packageName?: string | null;
  ready?: boolean;
};

export function BillingSection({ projectId, environments }: { projectId: string; environments: Array<{ id: string; name: string }> }) {
  const [activeTab, setActiveTab] = useState<"products" | "subscriptions" | "providers">("products");

  return (
    <div className="space-y-4">
      <SectionHeader title="صورتحساب و اشتراک" description="محصولات، طرح‌ها، اشتراک‌ها و پشتیبان‌های فروشگاه" />

      <div className="flex items-center gap-2 border-b border-border/60">
        {[
          { id: "products", label: "محصولات و طرح‌ها", icon: Boxes },
          { id: "subscriptions", label: "اشتراک‌ها", icon: CreditCard },
          { id: "providers", label: "فروشگاه‌ها", icon: Plus },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as typeof activeTab)}
            className={`px-3 py-2 text-sm border-b-2 -mb-px transition-colors ${
              activeTab === t.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === "products" && <ProductsTab projectId={projectId} environments={environments} />}
      {activeTab === "subscriptions" && <SubscriptionsTab projectId={projectId} environments={environments} />}
      {activeTab === "providers" && <ProvidersTab projectId={projectId} environments={environments} />}
    </div>
  );
}

function ProductsTab({ projectId, environments }: { projectId: string; environments: Array<{ id: string; name: string }> }) {
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [pCode, setPCode] = useState("");
  const [pName, setPName] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [plCode, setPlCode] = useState("");
  const [plName, setPlName] = useState("");
  const [plPrice, setPlPrice] = useState("");
  const [plUnit, setPlUnit] = useState<"day" | "week" | "month" | "year">("month");
  const [plCount, setPlCount] = useState("1");
  const [plBillingType, setPlBillingType] = useState<"subscription" | "one_time">("subscription");
  const [plConsumable, setPlConsumable] = useState(false);

  const [mapTarget, setMapTarget] = useState<{ planId: string; planName: string } | null>(null);
  const [mapProvider, setMapProvider] = useState<"cafebazaar" | "myket">("cafebazaar");
  const [mapEnvId, setMapEnvId] = useState<string>(environments[0]?.id ?? "");
  const [mapSku, setMapSku] = useState("");
  const [mapping, setMapping] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);
  const [planEditor, setPlanEditor] = useState<{
    productId: string;
    plan?: ProductRow["plans"][number];
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: "product" | "plan";
    id: string;
    name: string;
  } | null>(null);

  const { data, isLoading } = useQuery<{ products: ProductRow[] }>({
    queryKey: ["project-products", projectId],
    queryFn: async () => {
      const r = await fetch(`/api/projects/${projectId}/products`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error?.message);
      return { products: json.data.products };
    },
    staleTime: 0,
    refetchOnMount: true,
    retry: 1,
  });

  async function handleCreate() {
    if (creating) return;
    if (pCode.length < 2 || pName.length < 2) return toast.error("کد و نام محصول الزامی است");
    if (plCode.length < 2 || plName.length < 2) return toast.error("کد و نام طرح الزامی است");
    setCreating(true);
    try {
      // Create product
      const r1 = await fetch(`/api/projects/${projectId}/products`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: pCode, name: pName, description: pDesc || null }),
      });
      const j1 = await r1.json();
      if (!r1.ok) return toast.error(j1.error?.message ?? "خطا در ساخت محصول");
      const productId = j1.data.product.id;

      // Create plan
      const r2 = await fetch(`/api/projects/${projectId}/plans`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productId,
          code: plCode,
          name: plName,
          billingType: plBillingType,
          consumable: plBillingType === "one_time" ? plConsumable : false,
          billingPeriodUnit: plUnit,
          billingPeriodCount: Number(plCount),
          price: Number(plPrice),
          currency: "IRR",
          entitlements: [{ code: "pro", value: true }],
        }),
      });
      const j2 = await r2.json();
      if (!r2.ok) return toast.error(j2.error?.message ?? "خطا در ساخت طرح");

      toast.success("محصول و طرح ساخته شد");
      setCreateOpen(false);
      setPCode(""); setPName(""); setPDesc(""); setPlCode(""); setPlName(""); setPlPrice("");
      setPlBillingType("subscription");
      setPlConsumable(false);
      qc.invalidateQueries({ queryKey: ["project-products", projectId] });
    } finally {
      setCreating(false);
    }
  }

  async function handleMap() {
    if (!mapTarget) return;
    if (!mapEnvId) return toast.error("یک محیط انتخاب کنید");
    const sku = mapSku.trim();
    if (!sku) return toast.error("شناسه محصول فروشگاه را وارد کنید");
    setMapping(true);
    try {
      const r = await fetch(`/api/projects/${projectId}/provider-products`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          planId: mapTarget.planId,
          provider: mapProvider,
          environmentId: mapEnvId,
          storeProductId: sku,
        }),
      });
      const j = await r.json();
      if (!r.ok) return toast.error(j.error?.message ?? "خطا در اتصال محصول");
      toast.success("محصول فروشگاه به طرح متصل شد");
      setMapTarget(null);
      setMapSku("");
      qc.invalidateQueries({ queryKey: ["project-products", projectId] });
    } finally {
      setMapping(false);
    }
  }

  async function handleUnmap(mappingId: string) {
    const r = await fetch(`/api/projects/${projectId}/provider-products/${mappingId}`, {
      method: "DELETE",
    });
    if (!r.ok) {
      const j = await r.json();
      return toast.error(j.error?.message ?? "خطا در حذف اتصال");
    }
    toast.success("اتصال حذف شد");
    qc.invalidateQueries({ queryKey: ["project-products", projectId] });
  }

  async function handleDeleteTarget() {
    if (!deleteTarget) return;
    const url =
      deleteTarget.type === "product"
        ? `/api/projects/${projectId}/products/${deleteTarget.id}`
        : `/api/projects/${projectId}/plans/${deleteTarget.id}`;
    const response = await fetch(url, { method: "DELETE" });
    const json = await response.json();
    if (!response.ok) {
      toast.error(json.error?.message ?? "حذف ناموفق بود");
      return;
    }
    toast.success(deleteTarget.type === "product" ? "محصول حذف شد" : "طرح حذف شد");
    setDeleteTarget(null);
    qc.invalidateQueries({ queryKey: ["project-products", projectId] });
  }

  const products = data?.products ?? [];

  return (
    <div>
      <div className="flex justify-end mb-3">
        <Button size="sm" className="gap-2" onClick={() => setCreateOpen(true)}>
          <Plus className="size-4" /> محصول + طرح جدید
        </Button>
      </div>

      {isLoading ? <SectionLoading /> : products.length === 0 ? (
        <EmptyState icon={Boxes} title="هیچ محصولی وجود ندارد" description="محصولات و طرح‌ها را بسازید تا کاربران بتوانند اشتراک بخرند." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {products.map((p) => (
            <Card key={p.id} className="bg-card/40 border-border/60">
              <CardContent className="p-4">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="font-semibold">{p.name}</div>
                    <div className="text-xs text-muted-foreground font-mono">{p.code}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <StatusBadge value={p.status} />
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`عملیات محصول ${p.name}`}>
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-[185px]">
                        <DropdownMenuItem className="gap-2 text-[13px]" onClick={() => setEditingProduct(p)}>
                          <Pencil className="size-3.5" />
                          ویرایش محصول
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="gap-2 text-[13px]"
                          onClick={() => setPlanEditor({ productId: p.id })}
                        >
                          <Plus className="size-3.5" />
                          افزودن طرح
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          className="gap-2 text-[13px]"
                          onClick={() =>
                            setDeleteTarget({ type: "product", id: p.id, name: p.name })
                          }
                        >
                          <Trash2 className="size-3.5" />
                          حذف محصول
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                {p.description && <p className="text-sm text-muted-foreground mb-3">{p.description}</p>}
                <div className="space-y-2 mt-3 border-t border-border/60 pt-3">
                  {p.plans.map((pl) => (
                    <div key={pl.id} className="text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{pl.name}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono">{formatNumber(pl.price)} {pl.currency}</span>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label={`عملیات طرح ${pl.name}`}>
                                <MoreHorizontal className="size-3.5" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-[170px]">
                              <DropdownMenuItem
                                className="gap-2 text-[13px]"
                                onClick={() => setPlanEditor({ productId: p.id, plan: pl })}
                              >
                                <Pencil className="size-3.5" />
                                ویرایش طرح
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                className="gap-2 text-[13px]"
                                onClick={() =>
                                  setDeleteTarget({ type: "plan", id: pl.id, name: pl.name })
                                }
                              >
                                <Trash2 className="size-3.5" />
                                حذف طرح
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        {pl.billingType === "one_time" ? (
                          <span>{pl.consumable ? "خرید مصرفی (اعتبار)" : "خرید یک‌بارمصرف"}</span>
                        ) : (
                          <span>{toPersianDigits(pl.billingPeriodCount)} {periodLabel(pl.billingPeriodUnit)}</span>
                        )}
                        <StatusBadge value={pl.status} />
                      </div>
                      <div className="text-muted-foreground">
                        {formatNumber(pl.subscriptionsCount)} اشتراک · {formatNumber(pl.purchasesCount)} خرید
                      </div>
                      {pl.entitlements.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {pl.entitlements.map((e) => (
                            <span key={e.code} className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">{e.code}</span>
                          ))}
                        </div>
                      )}
                      <div className="pt-1.5 space-y-1">
                        <div className="text-[11px] text-muted-foreground">محصول فروشگاه (SKU)</div>
                        <div className="flex flex-wrap items-center gap-1">
                          {pl.providerProducts.map((pp) => {
                            const envName = environments.find((e) => e.id === pp.environmentId)?.name;
                            return (
                              <span
                                key={pp.id}
                                className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md bg-muted border border-border font-mono"
                                dir="ltr"
                              >
                                {pp.provider}:{pp.storeProductId}
                                {envName ? <span className="text-muted-foreground font-sans">({envName})</span> : null}
                                <button
                                  type="button"
                                  className="text-muted-foreground hover:text-destructive"
                                  aria-label="حذف اتصال"
                                  onClick={() => handleUnmap(pp.id)}
                                >
                                  <X className="size-3" />
                                </button>
                              </span>
                            );
                          })}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px] gap-1"
                            onClick={() => {
                              setMapTarget({ planId: pl.id, planName: pl.name });
                              setMapSku("");
                            }}
                          >
                            <Plus className="size-3" /> اتصال SKU
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>ساخت محصول و طرح اولیه</DialogTitle>
            <DialogDescription>
              یک محصول (مثلاً "اشتراک پرو") + یک طرح (مثلاً "ماهانه") در یک عملیات ساخته می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-2 border-b border-border/60 pb-3">
              <div className="text-sm font-medium">محصول</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">کد</Label>
                  <Input value={pCode} onChange={(e) => setPCode(e.target.value)} placeholder="pro_plan" className="bg-card/40 font-mono" />
                </div>
                <div>
                  <Label className="text-xs">نام</Label>
                  <Input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="اشتراک پرو" className="bg-card/40" />
                </div>
              </div>
              <div>
                <Label className="text-xs">توضیحات</Label>
                <Input value={pDesc} onChange={(e) => setPDesc(e.target.value)} placeholder="اختیاری" className="bg-card/40" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="text-sm font-medium">طرح اولیه</div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">کد طرح</Label>
                  <Input value={plCode} onChange={(e) => setPlCode(e.target.value)} placeholder="monthly" className="bg-card/40 font-mono" />
                </div>
                <div>
                  <Label className="text-xs">نام طرح</Label>
                  <Input value={plName} onChange={(e) => setPlName(e.target.value)} placeholder="ماهانه" className="bg-card/40" />
                </div>
              </div>
              <div>
                <Label className="text-xs">نوع طرح</Label>
                <Select value={plBillingType} onValueChange={(v: typeof plBillingType) => setPlBillingType(v)}>
                  <SelectTrigger className="bg-card/40 mt-1.5"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="subscription">اشتراک تکرارشونده</SelectItem>
                    <SelectItem value="one_time">خرید یک‌بارمصرف</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {plBillingType === "subscription" ? (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <Label className="text-xs">قیمت (ریال)</Label>
                    <Input value={plPrice} onChange={(e) => setPlPrice(e.target.value)} type="number" placeholder="50000" className="bg-card/40" />
                  </div>
                  <div>
                    <Label className="text-xs">واحد دوره</Label>
                    <Select value={plUnit} onValueChange={(v: typeof plUnit) => setPlUnit(v)}>
                      <SelectTrigger className="bg-card/40"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="day">روز</SelectItem>
                        <SelectItem value="week">هفته</SelectItem>
                        <SelectItem value="month">ماه</SelectItem>
                        <SelectItem value="year">سال</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">تعداد دوره</Label>
                    <Input value={plCount} onChange={(e) => setPlCount(e.target.value)} type="number" className="bg-card/40" />
                  </div>
                </div>
              ) : (
                <div>
                  <Label className="text-xs">قیمت (ریال)</Label>
                  <Input value={plPrice} onChange={(e) => setPlPrice(e.target.value)} type="number" placeholder="50000" className="bg-card/40" />
                  <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={plConsumable}
                      onChange={(e) => setPlConsumable(e.target.checked)}
                    />
                    خرید مصرفی (افزایش موجودی اعتبار به‌جای دسترسی دائمی)
                  </label>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    قیمت نهایی را فروشگاه تعیین می‌کند؛ این مقدار فقط برای نمایش در پنل است.
                  </p>
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>انصراف</Button>
            <Button onClick={handleCreate} disabled={creating} className="gap-2">
              {creating && <Loader2 className="size-4 animate-spin" />} ساخت
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={mapTarget !== null} onOpenChange={(open) => { if (!open) setMapTarget(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>اتصال محصول فروشگاه</DialogTitle>
            <DialogDescription>
              شناسه محصولی (SKU) که در پیشخان بازار یا مایکت ساخته‌اید را به طرح
              «{mapTarget?.planName}» متصل کنید. تا زمانی که این اتصال ثبت نشود، خرید آن SKU پذیرفته نمی‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>فروشگاه</Label>
              <Select value={mapProvider} onValueChange={(v: "cafebazaar" | "myket") => setMapProvider(v)}>
                <SelectTrigger className="mt-1.5 bg-card/40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cafebazaar">کافه‌بازار</SelectItem>
                  <SelectItem value="myket">مایکت</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>محیط</Label>
              <Select value={mapEnvId} onValueChange={setMapEnvId}>
                <SelectTrigger className="mt-1.5 bg-card/40"><SelectValue placeholder="انتخاب محیط" /></SelectTrigger>
                <SelectContent>
                  {environments.map((e) => (
                    <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>شناسه محصول فروشگاه (SKU)</Label>
              <Input
                value={mapSku}
                onChange={(e) => setMapSku(e.target.value)}
                placeholder="pro_monthly_v1"
                dir="ltr"
                className="mt-1.5 bg-card/40 font-mono"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMapTarget(null)}>انصراف</Button>
            <Button onClick={handleMap} disabled={mapping || !mapEnvId} className="gap-2">
              {mapping && <Loader2 className="size-4 animate-spin" />} اتصال
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {editingProduct ? (
        <EditProductDialog
          key={editingProduct.id}
          projectId={projectId}
          product={editingProduct}
          open
          onOpenChange={(open) => {
            if (!open) setEditingProduct(null);
          }}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["project-products", projectId] });
          }}
        />
      ) : null}

      {planEditor ? (
        <PlanEditorDialog
          key={`${planEditor.productId}-${planEditor.plan?.id ?? "new"}`}
          projectId={projectId}
          editor={planEditor}
          open
          onOpenChange={(open) => {
            if (!open) setPlanEditor(null);
          }}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["project-products", projectId] });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`حذف ${deleteTarget?.type === "product" ? "محصول" : "طرح"} «${deleteTarget?.name ?? ""}»`}
        description={
          deleteTarget?.type === "product"
            ? "محصول و طرح‌های آن حذف می‌شوند. اگر خرید، اشتراک یا موجودی فعال داشته باشد، حذف انجام نمی‌شود."
            : "طرح حذف می‌شود. اگر خرید، اشتراک یا موجودی فعال داشته باشد، حذف انجام نمی‌شود."
        }
        confirmLabel="حذف"
        destructive
        onConfirm={handleDeleteTarget}
      />
    </div>
  );
}

function EditProductDialog({
  projectId,
  product,
  open,
  onOpenChange,
  onSaved,
}: {
  projectId: string;
  product: ProductRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(product.name);
  const [description, setDescription] = useState(product.description ?? "");
  const [status, setStatus] = useState(product.status);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (name.trim().length < 2) {
      toast.error("نام محصول باید حداقل ۲ کاراکتر باشد");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/projects/${projectId}/products/${product.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          status,
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        toast.error(json.error?.message ?? "ذخیره محصول ناموفق بود");
        return;
      }
      toast.success("محصول ذخیره شد");
      onOpenChange(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ویرایش محصول</DialogTitle>
          <DialogDescription>نام، توضیحات و وضعیت محصول را تغییر دهید.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label>نام</Label>
            <Input value={name} onChange={(event) => setName(event.target.value)} className="mt-1.5" autoFocus />
          </div>
          <div>
            <Label htmlFor="edit-product-description">توضیحات</Label>
            <Input
              id="edit-product-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="mt-1.5"
            />
          </div>
          <div>
            <Label>وضعیت</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">فعال</SelectItem>
                <SelectItem value="archived">بایگانی</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>انصراف</Button>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving && <Loader2 className="size-4 animate-spin" />}
            ذخیره
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlanEditorDialog({
  projectId,
  editor,
  open,
  onOpenChange,
  onSaved,
}: {
  projectId: string;
  editor: { productId: string; plan?: ProductRow["plans"][number] };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const plan = editor.plan;
  const [code, setCode] = useState(plan?.code ?? "");
  const [name, setName] = useState(plan?.name ?? "");
  const [billingType, setBillingType] = useState<"subscription" | "one_time">(
    (plan?.billingType as "subscription" | "one_time") ?? "subscription"
  );
  const [unit, setUnit] = useState<"day" | "week" | "month" | "year">(
    (plan?.billingPeriodUnit as "day" | "week" | "month" | "year") ?? "month"
  );
  const [count, setCount] = useState(String(plan?.billingPeriodCount ?? 1));
  const [price, setPrice] = useState(plan ? String(plan.price) : "");
  const [consumable, setConsumable] = useState(plan?.consumable ?? false);
  const [status, setStatus] = useState(plan?.status ?? "active");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!plan && code.trim().length < 2) {
      toast.error("کد طرح را وارد کنید");
      return;
    }
    if (name.trim().length < 2) {
      toast.error("نام طرح را وارد کنید");
      return;
    }
    if (!price || Number.isNaN(Number(price))) {
      toast.error("قیمت معتبر وارد کنید");
      return;
    }

    setSaving(true);
    try {
      const url = plan
        ? `/api/projects/${projectId}/plans/${plan.id}`
        : `/api/projects/${projectId}/plans`;
      const response = await fetch(url, {
        method: plan ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          plan
            ? {
                name: name.trim(),
                billingType,
                consumable: billingType === "one_time" ? consumable : false,
                billingPeriodUnit: unit,
                billingPeriodCount: Number(count) || 1,
                price: Number(price),
                status,
              }
            : {
                productId: editor.productId,
                code: code.trim(),
                name: name.trim(),
                billingType,
                consumable: billingType === "one_time" ? consumable : false,
                billingPeriodUnit: unit,
                billingPeriodCount: Number(count) || 1,
                price: Number(price),
                currency: "IRR",
                entitlements: [{ code: "pro", value: true }],
              }
        ),
      });
      const json = await response.json();
      if (!response.ok) {
        toast.error(json.error?.message ?? "ذخیره طرح ناموفق بود");
        return;
      }
      toast.success(plan ? "طرح ذخیره شد" : "طرح ساخته شد");
      onOpenChange(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{plan ? "ویرایش طرح" : "افزودن طرح"}</DialogTitle>
          <DialogDescription>نام، قیمت و دوره صورت‌حساب طرح را تنظیم کنید.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>کد طرح</Label>
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                disabled={!!plan}
                placeholder="monthly"
                className="mt-1.5 font-mono"
                dir="ltr"
              />
            </div>
            <div>
              <Label>نام طرح</Label>
              <Input value={name} onChange={(event) => setName(event.target.value)} className="mt-1.5" />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>نوع طرح</Label>
              <Select value={billingType} onValueChange={(value: typeof billingType) => setBillingType(value)}>
                <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="subscription">اشتراک تکرارشونده</SelectItem>
                  <SelectItem value="one_time">خرید یک‌بارمصرف</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>وضعیت</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">فعال</SelectItem>
                  <SelectItem value="archived">بایگانی</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>قیمت (ریال)</Label>
              <Input
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                type="number"
                className="mt-1.5"
              />
            </div>
            <div>
              <Label>واحد دوره</Label>
              <Select value={unit} onValueChange={(value: typeof unit) => setUnit(value)}>
                <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="day">روز</SelectItem>
                  <SelectItem value="week">هفته</SelectItem>
                  <SelectItem value="month">ماه</SelectItem>
                  <SelectItem value="year">سال</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>تعداد دوره</Label>
              <Input
                value={count}
                onChange={(event) => setCount(event.target.value)}
                type="number"
                min={1}
                className="mt-1.5"
              />
            </div>
          </div>
          {billingType === "one_time" && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={consumable}
                onChange={(event) => setConsumable(event.target.checked)}
              />
              خرید مصرفی (هر خرید موجودی اعتبار را افزایش می‌دهد و با API مصرف کم می‌شود)
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>انصراف</Button>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving && <Loader2 className="size-4 animate-spin" />}
            {plan ? "ذخیره" : "ساخت طرح"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SubscriptionsTab({ projectId, environments }: { projectId: string; environments: Array<{ id: string; name: string }> }) {
  const [envId, setEnvId] = useState<string | null>(environments[0]?.id ?? null);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery<{ subscriptions: SubscriptionRow[] }>({
    queryKey: ["project-subscriptions", projectId, envId],
    queryFn: async () => {
      const params = new URLSearchParams();
      const r = await fetch(`/api/projects/${projectId}/subscriptions?${params.toString()}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error?.message);
      return { subscriptions: json.data.subscriptions };
    },
    staleTime: 0,
    refetchOnMount: true,
    retry: 1,
  });

  const subs = (data?.subscriptions ?? []).filter((s) => !envId || s.environment?.id === envId);

  async function cancel(subId: string) {
    const r = await fetch(`/api/projects/${projectId}/subscriptions/${subId}/cancel`, { method: "POST" });
    if (!r.ok) {
      const j = await r.json();
      return toast.error(j.error?.message ?? "خطا");
    }
    toast.success("لغو در پایان دوره ثبت شد");
    qc.invalidateQueries({ queryKey: ["project-subscriptions", projectId, envId] });
  }

  async function refund(subId: string) {
    const r = await fetch(`/api/projects/${projectId}/subscriptions/${subId}/refund`, { method: "POST" });
    if (!r.ok) {
      const j = await r.json();
      return toast.error(j.error?.message ?? "خطا");
    }
    toast.success("اشتراک ابطال شد و دسترسی‌ها حذف شد");
    qc.invalidateQueries({ queryKey: ["project-subscriptions", projectId, envId] });
  }

  return (
    <div>
      <div className="mb-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {environments.map((e) => (
            <button
              key={e.id}
              onClick={() => setEnvId(e.id)}
              className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap border ${
                envId === e.id ? "bg-primary text-primary-foreground border-primary" : "bg-card/40 text-muted-foreground border-border"
              }`}
            >
              {e.name}
            </button>
          ))}
        </div>
      </div>
      {isLoading ? <SectionLoading /> : subs.length === 0 ? (
        <EmptyState icon={CreditCard} title="اشتراکی وجود ندارد" description="وقتی کاربران خرید انجام دهند، اشتراک اینجا نمایش داده می‌شود." />
      ) : (
        <Card className="bg-card/40 border-border/60">
          <CardContent className="p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/60 text-xs text-muted-foreground">
                  <th className="text-right px-4 py-3 font-medium">کاربر</th>
                  <th className="text-right px-4 py-3 font-medium">طرح</th>
                  <th className="text-right px-4 py-3 font-medium">فروشگاه</th>
                  <th className="text-right px-4 py-3 font-medium">پایان دوره</th>
                  <th className="text-right px-4 py-3 font-medium">وضعیت</th>
                  <th className="text-right px-4 py-3 font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {subs.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="font-medium">{s.user.displayName ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">{s.user.email ?? "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{s.plan ? `${s.plan.name} (${s.plan.product})` : "—"}</td>
                    <td className="px-4 py-3 text-xs">{s.provider}</td>
                    <td className="px-4 py-3 text-xs">{s.currentPeriodEnd ? formatDateShort(s.currentPeriodEnd) : "—"}</td>
                    <td className="px-4 py-3"><StatusBadge value={s.status} /></td>
                    <td className="px-4 py-3">
                      {s.status === "active" && !s.cancelAtPeriodEnd && (
                        <Button size="sm" variant="ghost" className="text-destructive h-7 text-xs" onClick={() => cancel(s.id)}>
                          لغو
                        </Button>
                      )}
                      {s.status === "active" && (
                        <Button size="sm" variant="ghost" className="text-destructive h-7 text-xs" onClick={() => refund(s.id)}>
                          ابطال
                        </Button>
                      )}
                      {s.cancelAtPeriodEnd && s.status === "active" && <span className="text-xs text-muted-foreground">لغو‌شده</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ProvidersTab({ projectId, environments }: { projectId: string; environments: Array<{ id: string; name: string }> }) {
  const qc = useQueryClient();
  const [envId, setEnvId] = useState<string | null>(environments[0]?.id ?? null);
  const [createOpen, setCreateOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [provName, setProvName] = useState<"cafebazaar" | "myket">("cafebazaar");
  const [displayName, setDisplayName] = useState("");
  const [connectionMode, setConnectionMode] = useState<"live" | "simulation">("live");
  const [packageName, setPackageName] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [refreshToken, setRefreshToken] = useState("");
  const [accessToken, setAccessToken] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["project-billing-providers", projectId, envId],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (envId) params.set("envId", envId);
      const r = await fetch(`/api/projects/${projectId}/billing-providers?${params.toString()}`);
      const json = await r.json();
      if (!r.ok) throw new Error(json.error?.message);
      return json.data;
    },
    staleTime: 0,
    refetchOnMount: true,
    retry: 1,
  });

  function storeConfiguration() {
    if (connectionMode === "simulation") return { mode: "simulation" };
    if (provName === "cafebazaar") {
      return { mode: "live", packageName, clientId, clientSecret, refreshToken };
    }
    return { mode: "live", packageName, accessToken };
  }

  async function handleCreate() {
    if (!envId) return toast.error("یک محیط انتخاب کنید");
    if (displayName.length < 2) return toast.error("نام نمایشی لازم است");
    const r = await fetch(`/api/projects/${projectId}/billing-providers`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        environmentId: envId,
        provider: provName,
        displayName,
        configuration: storeConfiguration(),
      }),
    });
    const j = await r.json();
    if (!r.ok) return toast.error(j.error?.message ?? "خطا");
    toast.success("فروشگاه اضافه شد");
    setCreateOpen(false);
    setDisplayName("");
    setPackageName("");
    setClientId("");
    setClientSecret("");
    setRefreshToken("");
    setAccessToken("");
    qc.invalidateQueries({ queryKey: ["project-billing-providers", projectId, envId] });
  }

  const providers = data?.providers ?? [];

  const [testing, setTesting] = useState<string | null>(null);
  const [editingProvider, setEditingProvider] = useState<ProviderRow | null>(null);
  const [deletingProvider, setDeletingProvider] = useState<ProviderRow | null>(null);

  async function testConnection(providerId: string) {
    setTesting(providerId);
    try {
      const r = await fetch(`/api/projects/${projectId}/billing-providers/${providerId}/test`, { method: "POST" });
      const j = await r.json();
      if (!r.ok) return toast.error(j.error?.message ?? "خطا در تست اتصال");
      if (j.data?.ok) toast.success(j.data.message ?? "اتصال برقرار است");
      else toast.error(j.data?.message ?? "تست اتصال ناموفق بود");
    } finally {
      setTesting(null);
    }
  }

  async function removeProvider() {
    if (!deletingProvider) return;
    const r = await fetch(`/api/projects/${projectId}/billing-providers/${deletingProvider.id}`, { method: "DELETE" });
    const j = await r.json();
    if (!r.ok) {
      toast.error(j.error?.message ?? "خطا");
      return;
    }
    toast.success("فروشگاه حذف شد");
    setDeletingProvider(null);
    qc.invalidateQueries({ queryKey: ["project-billing-providers", projectId, envId] });
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {environments.map((e) => (
            <button
              key={e.id}
              onClick={() => setEnvId(e.id)}
              className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap border ${
                envId === e.id ? "bg-primary text-primary-foreground border-primary" : "bg-card/40 text-muted-foreground border-border"
              }`}
            >
              {e.name}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="gap-2" onClick={() => setGuideOpen(true)}>
            <BookOpen className="size-4" /> روند اتصال اپ واقعی
          </Button>
          <Button size="sm" className="gap-2" onClick={() => setCreateOpen(true)} disabled={!envId}>
            <Plus className="size-4" /> فروشگاه جدید
          </Button>
        </div>
      </div>

      <div className="mb-4 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm leading-6">
        حالت واقعی، خرید را از سرور کافه‌بازار یا مایکت استعلام می‌کند. کلیدها رمز می‌شوند و دوباره در این صفحه نشان داده نمی‌شوند. توکن آزمایشی demo فقط در توسعه و پیش‌تولید کار می‌کند.
      </div>

      {isLoading ? <SectionLoading /> : providers.length === 0 ? (
        <EmptyState icon={Plus} title="فروشگاهی پیکربندی نشده" description="برای اپ واقعی حالت اتصال واقعی را انتخاب کنید. راهنما ترتیب ثبت در پیشخان را می‌گوید." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {providers.map((p: ProviderRow) => (
            <Card key={p.id} className="bg-card/40 border-border/60">
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-semibold">{p.displayName}</div>
                    <div className="text-xs text-muted-foreground font-mono">{p.provider}</div>
                  </div>
                  <StatusBadge value={p.status} />
                </div>
                <div className="text-xs text-muted-foreground mt-2">
                  {p.mode === "live" ? "اتصال واقعی" : "آزمایشی"}
                  {p.packageName ? <span className="font-mono" dir="ltr"> · {p.packageName}</span> : null}
                  {p.mode === "live" && !p.ready ? " · کلید خوانده نشد" : null}
                </div>
                <div className="text-xs text-muted-foreground mt-1">محیط: {p.environment.name}</div>
                <div className="text-xs text-muted-foreground mt-1">
                  ساخته شد: {formatDateShort(p.createdAt)}
                </div>
                <div className="flex items-center gap-2 mt-3">
                  {p.mode === "live" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1.5"
                      disabled={testing === p.id}
                      onClick={() => testConnection(p.id)}
                    >
                      {testing === p.id && <Loader2 className="size-3 animate-spin" />} تست اتصال
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1.5"
                    onClick={() => setEditingProvider(p)}
                  >
                    <Pencil className="size-3" /> ویرایش
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs text-destructive gap-1.5"
                    onClick={() => setDeletingProvider(p)}
                  >
                    <Trash2 className="size-3" /> حذف
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card className="bg-card/40 border-border/60 mt-4">
        <CardContent className="p-4">
          <h4 className="font-semibold text-sm mb-3">ماتریس قابلیت‌ها (Capability Matrix)</h4>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/60 text-muted-foreground">
                <th className="text-right py-2 font-medium">فروشگاه</th>
                <th className="text-right py-2 font-medium">اشتراک تکرارشونده</th>
                <th className="text-right py-2 font-medium">وب‌هوک</th>
                <th className="text-right py-2 font-medium">احراز سمت-سرور</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(CAPABILITY_MATRIX).map(([k, v]) => (
                <tr key={k} className="border-b border-border/30">
                  <td className="py-2 font-mono">{k}</td>
                  <td className="py-2">{v.recurring ? <span className="text-success">✓</span> : <span className="text-destructive">✗</span>}</td>
                  <td className="py-2">{v.webhooks ? <span className="text-success">✓</span> : <span className="text-destructive">✗</span>}</td>
                  <td className="py-2">{v.serverVerification ? <span className="text-success">✓</span> : <span className="text-destructive">✗</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="text-xs text-muted-foreground mt-2">
            احراز سمت سرور برای هر دو فروشگاه فعال است. وب‌هوک امضاشده در این نسخه استفاده نمی‌شود.
          </div>
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg max-h-[min(85svh,760px)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>افزودن فروشگاه</DialogTitle>
            <DialogDescription>
              اتصال واقعی را برای همین محیط ذخیره کنید. هر محیط کلید جدا دارد.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label>فروشگاه</Label>
              <Select value={provName} onValueChange={(v: typeof provName) => setProvName(v)}>
                <SelectTrigger className="mt-1.5 bg-card/40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cafebazaar">کافه‌بازار</SelectItem>
                  <SelectItem value="myket">مایکت</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>نوع اتصال</Label>
              <Select value={connectionMode} onValueChange={(v: "live" | "simulation") => setConnectionMode(v)}>
                <SelectTrigger className="mt-1.5 bg-card/40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="live">واقعی</SelectItem>
                  <SelectItem value="simulation">آزمایشی، فقط توکن demo</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>نام نمایشی</Label>
              <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="مثلاً: فروشگاه اصلی" className="mt-1.5 bg-card/40" />
            </div>
            {connectionMode === "live" && (
              <>
                <div>
                  <Label>نام بسته</Label>
                  <Input value={packageName} onChange={(e) => setPackageName(e.target.value)} placeholder="ir.example.app" dir="ltr" className="mt-1.5 bg-card/40 font-mono" />
                </div>
                {provName === "cafebazaar" ? (
                  <>
                    <div>
                      <Label>Client ID</Label>
                      <Input value={clientId} onChange={(e) => setClientId(e.target.value)} dir="ltr" autoComplete="off" className="mt-1.5 bg-card/40 font-mono" />
                    </div>
                    <div>
                      <Label>Client Secret</Label>
                      <Input value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} type="password" dir="ltr" autoComplete="off" className="mt-1.5 bg-card/40 font-mono" />
                    </div>
                    <div>
                      <Label>Refresh Token</Label>
                      <Input value={refreshToken} onChange={(e) => setRefreshToken(e.target.value)} type="password" dir="ltr" autoComplete="off" className="mt-1.5 bg-card/40 font-mono" />
                    </div>
                  </>
                ) : (
                  <div>
                    <Label>X-Access-Token</Label>
                    <Input value={accessToken} onChange={(e) => setAccessToken(e.target.value)} type="password" dir="ltr" autoComplete="off" className="mt-1.5 bg-card/40 font-mono" />
                  </div>
                )}
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>انصراف</Button>
            <Button onClick={handleCreate}>افزودن</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <StoreSetupGuide open={guideOpen} onOpenChange={setGuideOpen} />

      {editingProvider ? (
        <EditProviderDialog
          key={editingProvider.id}
          projectId={projectId}
          provider={editingProvider}
          open
          onOpenChange={(open) => {
            if (!open) setEditingProvider(null);
          }}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["project-billing-providers", projectId, envId] });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deletingProvider !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingProvider(null);
        }}
        title={`حذف فروشگاه «${deletingProvider?.displayName ?? ""}»`}
        description="پیکربندی این فروشگاه و کلیدهای ذخیره‌شده حذف می‌شوند. خریدهای قبلی و اشتراک‌های موجود دست‌نخورده می‌مانند."
        confirmLabel="حذف فروشگاه"
        destructive
        onConfirm={removeProvider}
      />
    </div>
  );
}

function EditProviderDialog({
  projectId,
  provider,
  open,
  onOpenChange,
  onSaved,
}: {
  projectId: string;
  provider: ProviderRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [displayName, setDisplayName] = useState(provider.displayName);
  const [status, setStatus] = useState<"active" | "inactive">(
    provider.status === "inactive" ? "inactive" : "active"
  );
  const [connectionMode, setConnectionMode] = useState<"live" | "simulation">(
    provider.mode === "simulation" ? "simulation" : "live"
  );
  const [packageName, setPackageName] = useState(provider.packageName ?? "");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [refreshToken, setRefreshToken] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (displayName.trim().length < 2) {
      toast.error("نام نمایشی باید حداقل ۲ کاراکتر باشد");
      return;
    }

    const body: Record<string, unknown> = {
      displayName: displayName.trim(),
      status,
    };

    if (connectionMode === "simulation") {
      if (provider.mode !== "simulation") body.configuration = { mode: "simulation" };
    } else if (provider.provider === "cafebazaar") {
      const keyFields = [clientId, clientSecret, refreshToken];
      const fields = [packageName, clientId, clientSecret, refreshToken];
      const anyProvided = keyFields.some(Boolean);
      const allProvided = fields.every(Boolean);
      if (anyProvided && !allProvided) {
        toast.error("برای تغییر کلیدهای بازار، هر چهار فیلد را کامل کنید");
        return;
      }
      if (provider.mode !== "live" && !allProvided) {
        toast.error("برای اتصال واقعی، نام بسته و کلیدهای بازار را وارد کنید");
        return;
      }
      if (allProvided) {
        body.configuration = {
          mode: "live",
          packageName: packageName.trim(),
          clientId: clientId.trim(),
          clientSecret: clientSecret.trim(),
          refreshToken: refreshToken.trim(),
        };
      }
    } else {
      const fields = [packageName, accessToken];
      const anyProvided = Boolean(accessToken);
      const allProvided = fields.every(Boolean);
      if (anyProvided && !allProvided) {
        toast.error("برای تغییر کلید مایکت، نام بسته و توکن دسترسی را کامل کنید");
        return;
      }
      if (provider.mode !== "live" && !allProvided) {
        toast.error("برای اتصال واقعی، نام بسته و توکن مایکت را وارد کنید");
        return;
      }
      if (allProvided) {
        body.configuration = {
          mode: "live",
          packageName: packageName.trim(),
          accessToken: accessToken.trim(),
        };
      }
    }

    setSaving(true);
    try {
      const response = await fetch(
        `/api/projects/${projectId}/billing-providers/${provider.id}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      );
      const json = await response.json();
      if (!response.ok) {
        toast.error(json.error?.message ?? "ذخیره فروشگاه ناموفق بود");
        return;
      }
      toast.success("فروشگاه ذخیره شد");
      onOpenChange(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  const bazaar = provider?.provider === "cafebazaar";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(85svh,760px)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>ویرایش فروشگاه</DialogTitle>
          <DialogDescription>
            نام، وضعیت و نوع اتصال را تغییر دهید. برای نگه‌داشتن کلیدهای فعلی، فیلدهای کلید را خالی بگذارید.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label>نام نمایشی</Label>
            <Input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className="mt-1.5"
              autoFocus
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>وضعیت</Label>
              <Select value={status} onValueChange={(value: typeof status) => setStatus(value)}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">فعال</SelectItem>
                  <SelectItem value="inactive">غیرفعال</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>نوع اتصال</Label>
              <Select
                value={connectionMode}
                onValueChange={(value: typeof connectionMode) => setConnectionMode(value)}
              >
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="live">واقعی</SelectItem>
                  <SelectItem value="simulation">آزمایشی</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {connectionMode === "live" ? (
            <>
              <div>
                <Label>نام بسته</Label>
                <Input
                  value={packageName}
                  onChange={(event) => setPackageName(event.target.value)}
                  placeholder="ir.example.app"
                  className="mt-1.5 font-mono"
                  dir="ltr"
                />
              </div>
              {bazaar ? (
                <>
                  <div>
                    <Label>Client ID</Label>
                    <Input
                      value={clientId}
                      onChange={(event) => setClientId(event.target.value)}
                      placeholder="کلید فعلی حفظ می‌شود"
                      className="mt-1.5 font-mono"
                      dir="ltr"
                      autoComplete="off"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label>Client Secret</Label>
                      <Input
                        value={clientSecret}
                        onChange={(event) => setClientSecret(event.target.value)}
                        type="password"
                        className="mt-1.5 font-mono"
                        dir="ltr"
                        autoComplete="off"
                      />
                    </div>
                    <div>
                      <Label>Refresh Token</Label>
                      <Input
                        value={refreshToken}
                        onChange={(event) => setRefreshToken(event.target.value)}
                        type="password"
                        className="mt-1.5 font-mono"
                        dir="ltr"
                        autoComplete="off"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <Label>X-Access-Token</Label>
                  <Input
                    value={accessToken}
                    onChange={(event) => setAccessToken(event.target.value)}
                    type="password"
                    placeholder="کلید فعلی حفظ می‌شود"
                    className="mt-1.5 font-mono"
                    dir="ltr"
                    autoComplete="off"
                  />
                </div>
              )}
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                برای تغییر کلیدها، همه فیلدهای لازم را کامل کنید. اگر ناقص باشند، فقط نام و وضعیت ذخیره می‌شود.
              </p>
            </>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            انصراف
          </Button>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving && <Loader2 className="size-4 animate-spin" />}
            ذخیره تغییرات
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StoreSetupGuide({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[min(85svh,760px)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>روند اتصال اپ واقعی به بازار و مایکت</DialogTitle>
          <DialogDescription>
            اپ می‌تواند هنوز منتشر نشده باشد. پیشخان، محصول و کلید سرور باید قبل از اولین خرید واقعی آماده باشند.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 text-sm leading-6">
          <section className="space-y-2">
            <h3 className="font-semibold">وضعیت تأیید</h3>
            <p className="text-muted-foreground">
              با اتصال واقعی، سرور توکن خرید را به کافه‌بازار یا مایکت می‌فرستد. این کار در توسعه و تولید یکسان است و به کلید همان محیط بستگی دارد. توکن‌هایی که با <span className="font-mono" dir="ltr">demo_v_</span> یا <span className="font-mono" dir="ltr">demo_s_</span> شروع شوند فقط در توسعه و پیش‌تولید قبول می‌شوند. در تولید باید توکن واقعی فروشگاه بیاید. بدنه درخواست <span className="font-mono" dir="ltr">productType</span> را هم می‌خواهد: <span className="font-mono" dir="ltr">inapp</span> یا <span className="font-mono" dir="ltr">subscription</span>.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-semibold">ترتیب کار</h3>
            <ol className="list-none space-y-3">
              <GuideStep n="۱" title="نام بسته را ثابت کنید">
                applicationId اندروید، مثلاً <span className="font-mono" dir="ltr">ir.atrina.app</span>، باید از همین اول نهایی باشد. بازار و مایکت محصول درون‌برنامه‌ای را به همین نام بسته وصل می‌کنند.
              </GuideStep>
              <GuideStep n="۲" title="اپ را در پیشخان هر فروشگاه ثبت کنید">
                قبل از تعریف محصول، خود اپ باید در پیشخان بازار و پیشخان مایکت وجود داشته باشد. می‌تواند هنوز منتشر نشده باشد. پروژه را در Atrina می‌توانید هم‌زمان بسازید، ولی محصول فروشگاه را زودتر از ثبت اپ نمی‌شود ساخت.
              </GuideStep>
              <GuideStep n="۳" title="محصول درون‌برنامه‌ای بسازید">
                در پنل همان فروشگاه SKU را بسازید. همین شناسه باید در طرح Atrina به‌عنوان شناسه محصول فروشگاه ذخیره شود. قیمت را فروشگاه تعیین می‌کند، نه پنل Atrina.
              </GuideStep>
              <GuideStep n="۴" title="کلید تأیید سمت سرور را بگیرید">
                <div className="space-y-2">
                  <div className="font-medium text-foreground/80">بازار (CafeBazaar)</div>
                  <div>
                    <span className="font-medium text-foreground/80">۱) Client بسازید:</span>{" "}
                    به{" "}
                    <a
                      className="text-primary underline"
                      href="https://pardakht.cafebazaar.ir/panel/developer-api/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      pardakht.cafebazaar.ir/panel/developer-api
                    </a>{" "}
                    بروید، «New Client» بزنید و یک Redirect URI که در اختیار خودتان است ثبت کنید؛ سپس Client ID و Client Secret را بردارید.
                  </div>
                  <div>
                    <span className="font-medium text-foreground/80">۲) کد را بگیرید:</span>{" "}
                    این آدرس را (با client_id و redirect_uri خودتان) در مرورگر باز و تأیید کنید:
                    <code className="mt-1 block rounded bg-muted px-2 py-1 text-[11px] overflow-x-auto" dir="ltr">
                      https://pardakht.cafebazaar.ir/devapi/v2/auth/authorize/?response_type=code&access_type=offline&redirect_uri=REDIRECT_URI&client_id=CLIENT_ID
                    </code>
                    بعد از تأیید به <code dir="ltr">REDIRECT_URI?code=...</code> می‌روید؛ مقدار <code dir="ltr">code</code> را کپی کنید.
                  </div>
                  <div>
                    <span className="font-medium text-foreground/80">۳) کد را به Refresh Token تبدیل کنید:</span>{" "}
                    به{" "}
                    <a
                      className="text-primary underline"
                      href="https://pardakht.cafebazaar.ir/devapi/v2/auth/token/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      pardakht.cafebazaar.ir/devapi/v2/auth/token
                    </a>{" "}
                    بروید و فیلدهایی که بازار در همان صفحه خواسته را پر کنید:
                    <code className="mt-1 block rounded bg-muted px-2 py-1 text-[11px]" dir="ltr">
                      grant_type=authorization_code · code=... · client_id=... · client_secret=... · redirect_uri=...
                    </code>
                    در پاسخ، <code dir="ltr">refresh_token</code> را بردارید و همراه Client ID و Client Secret در همین فرم بگذارید.
                  </div>
                  <div className="text-xs text-muted-foreground">
                    سرور access token را خودش تازه می‌کند. خرید یک‌بارمصرف با{" "}
                    <span className="font-mono" dir="ltr">purchaseState = 0</span> معتبر است و اشتراک تا وقتی{" "}
                    <span className="font-mono" dir="ltr">validUntilTimestampMsec</span> نگذشته فعال می‌ماند.
                  </div>
                  <div className="font-medium text-foreground/80 pt-1">مایکت (Myket)</div>
                  <div>
                    از بخش محصولات درون‌برنامه‌ای همان اپ،{" "}
                    <span className="font-mono" dir="ltr">X-Access-Token</span> را بردارید و فقط اینجا ذخیره کنید. این کلید نباید داخل اپ باشد. خرید معتبر{" "}
                    <span className="font-mono" dir="ltr">purchaseState = 0</span> است.
                  </div>
                </div>
              </GuideStep>
              <GuideStep n="۵" title="خرید را از اپ شروع کنید و توکن را به Atrina بدهید">
                اپ با SDK خود بازار یا مایکت خرید را شروع می‌کند. بعد از موفقیت، purchase token را همراه شناسه محصول به <span className="font-mono text-[11px]" dir="ltr">POST /api/v1/billing/purchases/verify</span> می‌فرستد. تحویل قابلیت باید بعد از تأیید سرور باشد، نه فقط بعد از پاسخ داخل دستگاه.
              </GuideStep>
            </ol>
          </section>

          <section className="rounded-xl border border-border bg-muted/30 p-3 text-muted-foreground">
            منبع روند بازار: راهنمای پرداخت درون‌برنامه‌ای و API اعتبارسنجی در developers.cafebazaar.ir. منبع مایکت: صحت‌سنجی خرید سرور به سرور در پایگاه دانش myket.ir. تاریخ تطبیق این متن: ۳ آبان ۱۴۰۵.
          </section>
        </div>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>متوجه شدم</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GuideStep({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 size-7 shrink-0 rounded-lg bg-primary/15 text-primary text-xs font-semibold flex items-center justify-center">
        {n}
      </span>
      <div>
        <div className="font-medium">{title}</div>
        <div className="text-muted-foreground mt-0.5">{children}</div>
      </div>
    </li>
  );
}

function periodLabel(unit: string): string {
  const map: Record<string, string> = { day: "روز", week: "هفته", month: "ماه", year: "سال" };
  return map[unit] ?? unit;
}
