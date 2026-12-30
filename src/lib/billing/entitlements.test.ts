import { describe, expect, it, vi, beforeEach } from "vitest";

/**
 * Integration test for entitlement resolution and consumable balances.
 *
 * Mocks the Prisma client with a minimal in-memory store so the billing core
 * (resolveEntitlements, consumeEntitlement) is exercised end-to-end without a
 * database.
 */

type Ent = { id: string; code: string; name: string };
type PlanEntitlement = { entitlementId: string; value: string; entitlement: Ent };
type Plan = { id: string; billingType: string; consumable: boolean; planEntitlements: PlanEntitlement[] };
type Subscription = { id: string; projectUserId: string; status: string; currentPeriodEnd: Date; plan: Plan };
type Purchase = { id: string; projectUserId: string; status: string; plan: Plan | null };
type Balance = { id: string; projectUserId: string; entitlementId: string; balance: bigint; entitlement: Ent };

const { fakeDb, store } = vi.hoisted(() => {
  const store: { subscriptions: Subscription[]; purchases: Purchase[]; balances: Balance[] } = {
    subscriptions: [],
    purchases: [],
    balances: [],
  };

  const matches = (where: Record<string, unknown>, row: Record<string, unknown>): boolean => {
    for (const [key, value] of Object.entries(where)) {
      if (value === undefined) continue;
      if (key === "status" && row.status !== value) return false;
      if (key === "projectUserId" && row.projectUserId !== value) return false;
      if (key === "currentPeriodEnd") {
        const op = value as { gte?: Date; lt?: Date };
        const d = row.currentPeriodEnd as Date;
        if (op.gte && d < op.gte) return false;
        if (op.lt && d >= op.lt) return false;
      }
      if (key === "balance") {
        const op = value as { gt?: bigint };
        const b = row.balance as bigint;
        if (op.gt !== undefined && b <= op.gt) return false;
      }
      if (key === "plan" && typeof value === "object" && value !== null) {
        if (!row.plan) return false;
        const planWhere = value as { billingType?: string; consumable?: boolean };
        if (planWhere.billingType && (row.plan as Plan).billingType !== planWhere.billingType) return false;
        if (planWhere.consumable !== undefined && (row.plan as Plan).consumable !== planWhere.consumable) return false;
      }
      if (key === "entitlement" && typeof value === "object" && value !== null) {
        const code = (value as { code: string }).code;
        if ((row as Balance).entitlement.code !== code) return false;
      }
    }
    return true;
  };

  const fakeDb = {
    subscription: {
      findMany: async (args: { where: Record<string, unknown> }) =>
        store.subscriptions.filter((s) => matches(args.where, s as unknown as Record<string, unknown>)),
    },
    purchase: {
      findMany: async (args: { where: Record<string, unknown> }) =>
        store.purchases.filter((p) => matches(args.where, p as unknown as Record<string, unknown>)),
    },
    entitlementBalance: {
      findMany: async (args: { where: Record<string, unknown> }) =>
        store.balances.filter((b) => matches(args.where, b as unknown as Record<string, unknown>)),
      update: async (args: { where: { id: string }; data: { balance: { decrement: bigint } } }) => {
        const b = store.balances.find((x) => x.id === args.where.id);
        if (!b) throw new Error("balance not found");
        b.balance -= args.data.balance.decrement;
        return b;
      },
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(fakeDb),
    $queryRaw: async () => [],
  };

  return { fakeDb, store };
});

vi.mock("@/lib/db", () => ({ db: fakeDb }));

import { consumeEntitlement, resolveEntitlements } from "@/lib/billing";

const now = new Date("2026-05-10T00:00:00Z");

const plan = (id: string, billingType: string, consumable: boolean, ents: PlanEntitlement[]): Plan => ({
  id,
  billingType,
  consumable,
  planEntitlements: ents,
});

const ent = (id: string, code: string, name: string): Ent => ({ id, code, name });

describe("resolveEntitlements", () => {
  beforeEach(() => {
    store.subscriptions = [];
    store.purchases = [];
    store.balances = [];
  });

  it("merges active subscription, one-time and consumable entitlements", async () => {
    const subEnt = ent("e1", "pro", "Pro");
    const oneTimeEnt = ent("e2", "lifetime", "Lifetime");
    const coinEnt = ent("e3", "coins", "Coins");

    store.subscriptions.push({
      id: "s1",
      projectUserId: "u1",
      status: "active",
      currentPeriodEnd: new Date("2026-06-10T00:00:00Z"),
      plan: plan("p1", "subscription", false, [{ entitlementId: "e1", value: "true", entitlement: subEnt }]),
    });
    store.purchases.push({
      id: "pu1",
      projectUserId: "u1",
      status: "verified",
      plan: plan("p2", "one_time", false, [{ entitlementId: "e2", value: "true", entitlement: oneTimeEnt }]),
    });
    store.balances.push({
      id: "b1",
      projectUserId: "u1",
      entitlementId: "e3",
      balance: 250n,
      entitlement: coinEnt,
    });

    const result = await resolveEntitlements("u1", now);
    const byCode = new Map(result.map((r) => [r.code, r.value]));

    expect(byCode.get("pro")).toBe(true);
    expect(byCode.get("lifetime")).toBe(true);
    expect(byCode.get("coins")).toBe(250);
  });

  it("excludes expired subscriptions and refunded one-time purchases", async () => {
    store.subscriptions.push({
      id: "s1",
      projectUserId: "u1",
      status: "active",
      currentPeriodEnd: new Date("2026-05-01T00:00:00Z"),
      plan: plan("p1", "subscription", false, [{ entitlementId: "e1", value: "true", entitlement: ent("e1", "pro", "Pro") }]),
    });
    store.purchases.push({
      id: "pu1",
      projectUserId: "u1",
      status: "refunded",
      plan: plan("p2", "one_time", false, [{ entitlementId: "e2", value: "true", entitlement: ent("e2", "lifetime", "Lifetime") }]),
    });

    const result = await resolveEntitlements("u1", now);
    expect(result).toEqual([]);
  });
});

describe("consumeEntitlement", () => {
  beforeEach(() => {
    store.subscriptions = [];
    store.purchases = [];
    store.balances = [];
  });

  it("decrements the aggregate balance and returns the remainder", async () => {
    store.balances.push(
      { id: "b1", projectUserId: "u1", entitlementId: "e3", balance: 100n, entitlement: ent("e3", "coins", "Coins") },
      { id: "b2", projectUserId: "u1", entitlementId: "e4", balance: 50n, entitlement: ent("e4", "coins", "Coins") }
    );

    const result = await consumeEntitlement("u1", "coins", 120);
    expect(result.ok).toBe(true);
    expect(result.remaining).toBe(30);
    expect(store.balances[0].balance).toBe(0n);
    expect(store.balances[1].balance).toBe(30n);
  });

  it("rejects when the balance is insufficient", async () => {
    store.balances.push({ id: "b1", projectUserId: "u1", entitlementId: "e3", balance: 10n, entitlement: ent("e3", "coins", "Coins") });

    const result = await consumeEntitlement("u1", "coins", 100);
    expect(result.ok).toBe(false);
    expect(result.remaining).toBe(10);
    expect(store.balances[0].balance).toBe(10n);
  });
});
