/**
 * Billing period math.
 *
 * Calendar units must not overflow into the next month: a subscription bought on
 * Jan 31 renews on Feb 28 (or Feb 29), not Mar 3. All arithmetic uses UTC so a
 * server timezone change can never move a renewal date.
 */

export type BillingUnit = "day" | "week" | "month" | "year";

export type PeriodPlan = {
  billingPeriodUnit: string;
  billingPeriodCount: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function lastDayOfUtcMonth(year: number, monthIndex: number): number {
  // Day 0 of the next month is the last day of this month.
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Add calendar months, clamping the day to the length of the target month.
 * Jan 31 + 1 month -> Feb 28/29; Mar 31 + 1 month -> Apr 30.
 */
export function addMonthsClamped(start: Date, months: number): Date {
  const day = start.getUTCDate();
  const shifted = new Date(start.getTime());
  // Move on the 1st so Date never rolls a short month into the next one.
  shifted.setUTCDate(1);
  shifted.setUTCMonth(shifted.getUTCMonth() + months);
  shifted.setUTCDate(
    Math.min(day, lastDayOfUtcMonth(shifted.getUTCFullYear(), shifted.getUTCMonth()))
  );
  return shifted;
}

/**
 * Compute the end of one billing period for a plan.
 */
export function computePeriodEnd(start: Date, unit: string, count: number): Date {
  const safeCount = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 1;
  switch (unit) {
    case "day":
      return new Date(start.getTime() + safeCount * DAY_MS);
    case "week":
      return new Date(start.getTime() + safeCount * 7 * DAY_MS);
    case "month":
      return addMonthsClamped(start, safeCount);
    case "year":
      return addMonthsClamped(start, safeCount * 12);
    default:
      // Legacy fallback: 30 days per unit.
      return new Date(start.getTime() + safeCount * 30 * DAY_MS);
  }
}

export type ResolvedPeriod = {
  start: Date;
  end: Date;
  /** True when an existing, still-running period was extended. */
  extended: boolean;
  /** True when the store did not report a newer period than the one already granted. */
  unchanged: boolean;
};

/**
 * Decide the period for a verified purchase.
 *
 * - A first purchase starts at the store purchase time.
 * - A renewal starts where the running period ends, so the user never loses days
 *   by renewing early and never gets a free period by replaying an old token.
 * - When the store reports `validUntil` (CafeBazaar subscriptions) that timestamp
 *   is authoritative, but it can only extend a period, never shorten it.
 */
export function resolveSubscriptionPeriod(input: {
  plan: PeriodPlan;
  purchasedAt: Date;
  storePeriodEnd?: Date | null;
  existingPeriodEnd?: Date | null;
  now?: Date;
}): ResolvedPeriod {
  const now = input.now ?? new Date();
  const currentEnd = input.existingPeriodEnd ?? null;
  const runningEnd =
    currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : null;
  const start = runningEnd ?? input.purchasedAt;
  const storeEnd = input.storePeriodEnd ?? null;

  if (storeEnd) {
    if (currentEnd && storeEnd.getTime() <= currentEnd.getTime()) {
      // The store has nothing newer than what we already granted.
      return { start: currentEnd, end: currentEnd, extended: false, unchanged: true };
    }
    return {
      start,
      end: storeEnd,
      extended: runningEnd !== null,
      unchanged: false,
    };
  }

  return {
    start,
    end: computePeriodEnd(start, input.plan.billingPeriodUnit, input.plan.billingPeriodCount),
    extended: runningEnd !== null,
    unchanged: false,
  };
}

/** Plans are subscriptions unless explicitly marked as a one-time purchase. */
export function isSubscriptionPlan(plan: { billingType?: string | null }): boolean {
  return (plan.billingType ?? "subscription") !== "one_time";
}
