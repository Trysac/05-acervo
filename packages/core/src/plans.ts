export type Plan = "free" | "pro";

export interface PlanLimits {
  /** Reviews a tenant may create per UTC day, deleted ones included. */
  reviewsPerDay: number;
  /** AI spend per UTC day, in USD, before the LLM stops being called. */
  aiDailyBudgetUsd: number;
}

/** Enforced server-side; the UI only mirrors these numbers. */
export const PLANS: Record<Plan, PlanLimits> = {
  free: { reviewsPerDay: 5, aiDailyBudgetUsd: 0.05 },
  pro: { reviewsPerDay: 200, aiDailyBudgetUsd: 2 },
};

/** ISO timestamp of 00:00 UTC on the day of `now`. */
export function startOfUtcDay(now: Date): string {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  ).toISOString();
}
