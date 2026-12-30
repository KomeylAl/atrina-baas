import { describe, expect, it } from "vitest";
import {
  addMonthsClamped,
  computePeriodEnd,
  resolveSubscriptionPeriod,
} from "@/lib/billing/period";

const plan = { billingPeriodUnit: "month", billingPeriodCount: 1 };

describe("calendar period math", () => {
  it("clamps month-end instead of overflowing into the next month", () => {
    expect(addMonthsClamped(new Date("2026-01-31T10:00:00Z"), 1).toISOString())
      .toBe("2026-02-28T10:00:00.000Z");
    expect(addMonthsClamped(new Date("2024-01-31T10:00:00Z"), 1).toISOString())
      .toBe("2024-02-29T10:00:00.000Z");
    expect(addMonthsClamped(new Date("2026-03-31T10:00:00Z"), 1).toISOString())
      .toBe("2026-04-30T10:00:00.000Z");
  });

  it("keeps the day when the target month is long enough", () => {
    expect(addMonthsClamped(new Date("2026-01-15T00:00:00Z"), 1).toISOString())
      .toBe("2026-02-15T00:00:00.000Z");
    expect(addMonthsClamped(new Date("2026-01-31T00:00:00Z"), 12).toISOString())
      .toBe("2027-01-31T00:00:00.000Z");
  });

  it("clamps leap day when adding a year", () => {
    expect(addMonthsClamped(new Date("2024-02-29T00:00:00Z"), 12).toISOString())
      .toBe("2025-02-28T00:00:00.000Z");
  });

  it("supports day, week and year units", () => {
    expect(computePeriodEnd(new Date("2026-05-01T00:00:00Z"), "day", 3).toISOString())
      .toBe("2026-05-04T00:00:00.000Z");
    expect(computePeriodEnd(new Date("2026-05-01T00:00:00Z"), "week", 2).toISOString())
      .toBe("2026-05-15T00:00:00.000Z");
    expect(computePeriodEnd(new Date("2026-05-01T00:00:00Z"), "year", 1).toISOString())
      .toBe("2027-05-01T00:00:00.000Z");
  });

  it("falls back to 30 days for an unknown unit", () => {
    expect(computePeriodEnd(new Date("2026-05-01T00:00:00Z"), "fortnight", 1).toISOString())
      .toBe("2026-05-31T00:00:00.000Z");
  });
});

describe("subscription period resolution", () => {
  const now = new Date("2026-05-10T00:00:00Z");

  it("starts a first purchase at the purchase time", () => {
    const period = resolveSubscriptionPeriod({
      plan,
      purchasedAt: new Date("2026-05-09T12:00:00Z"),
      now,
    });
    expect(period.start.toISOString()).toBe("2026-05-09T12:00:00.000Z");
    expect(period.end.toISOString()).toBe("2026-06-09T12:00:00.000Z");
    expect(period.extended).toBe(false);
  });

  it("extends from the running period end, not from today", () => {
    const period = resolveSubscriptionPeriod({
      plan,
      purchasedAt: new Date("2026-05-10T00:00:00Z"),
      existingPeriodEnd: new Date("2026-05-25T00:00:00Z"),
      now,
    });
    expect(period.start.toISOString()).toBe("2026-05-25T00:00:00.000Z");
    expect(period.end.toISOString()).toBe("2026-06-25T00:00:00.000Z");
    expect(period.extended).toBe(true);
  });

  it("uses the store validity when it is newer than what was granted", () => {
    const period = resolveSubscriptionPeriod({
      plan,
      purchasedAt: new Date("2026-05-10T00:00:00Z"),
      existingPeriodEnd: new Date("2026-05-25T00:00:00Z"),
      storePeriodEnd: new Date("2026-06-25T00:00:00Z"),
      now,
    });
    expect(period.start.toISOString()).toBe("2026-05-25T00:00:00.000Z");
    expect(period.end.toISOString()).toBe("2026-06-25T00:00:00.000Z");
  });

  it("never grants a free period when the store reports no renewal", () => {
    const existing = new Date("2026-05-25T00:00:00Z");
    const period = resolveSubscriptionPeriod({
      plan,
      purchasedAt: new Date("2026-05-10T00:00:00Z"),
      existingPeriodEnd: existing,
      storePeriodEnd: new Date(existing),
      now,
    });
    expect(period.end.toISOString()).toBe(existing.toISOString());
    expect(period.unchanged).toBe(true);
    expect(period.extended).toBe(false);
  });

  it("does not treat an expired period as a running one", () => {
    const period = resolveSubscriptionPeriod({
      plan,
      purchasedAt: new Date("2026-05-09T00:00:00Z"),
      existingPeriodEnd: new Date("2026-05-01T00:00:00Z"),
      now,
    });
    expect(period.start.toISOString()).toBe("2026-05-09T00:00:00.000Z");
    expect(period.extended).toBe(false);
  });
});
