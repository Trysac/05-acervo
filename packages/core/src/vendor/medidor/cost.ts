import { NoPriceError, StalePricingError, UnknownModelError, ValidationError } from "./errors.ts";
import type { PriceRow, PricingTable, Usage } from "./types.ts";

const DAY_MS = 86_400_000;
const USAGE_FIELDS = [
  "input_tokens",
  "output_tokens",
  "cache_read_tokens",
  "cache_write_tokens",
] as const;

/** Round to 1e-9 USD (R2). */
export function roundUsd(x: number): number {
  return Math.round(x * 1e9) / 1e9;
}

export function toInstant(at: string | Date, what = "timestamp"): number {
  const ms = at instanceof Date ? at.getTime() : Date.parse(at);
  if (!Number.isFinite(ms)) throw new ValidationError([`${what}: not a valid date-time`]);
  return ms;
}

function dayStart(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function checkUsage(usage: Usage): void {
  const issues: string[] = [];
  for (const f of USAGE_FIELDS) {
    const v = usage[f];
    if (!Number.isInteger(v) || v < 0) issues.push(`usage.${f}: must be an integer >= 0`);
  }
  if (
    issues.length === 0 &&
    usage.cache_read_tokens + usage.cache_write_tokens > usage.input_tokens
  )
    issues.push("usage: cache_read_tokens + cache_write_tokens exceed input_tokens");
  if (issues.length) throw new ValidationError(issues, "usage");
}

/** The row whose [valid_from, valid_to) holds `at`, compared in UTC. */
export function priceRowAt(table: PricingTable, model: string, at: string | Date): PriceRow {
  const entry = table.models[model];
  if (!entry) throw new UnknownModelError(model);
  const t = toInstant(at, "at");
  const row = entry.rows.find(
    (r) => dayStart(r.valid_from) <= t && (r.valid_to === null || t < dayStart(r.valid_to)),
  );
  if (!row) throw new NoPriceError(model, new Date(t).toISOString());
  return row;
}

/** Cost in USD of one call (R2, R3). Pure: no clock. */
export function costOf(
  usage: Usage,
  model: string,
  at: string | Date,
  table: PricingTable,
): number {
  checkUsage(usage);
  const row = priceRowAt(table, model, at);
  const tiered = row.tier !== undefined && usage.input_tokens > row.tier.above_input_tokens;
  const inRate = tiered && row.tier ? row.tier.input : row.input;
  const outRate = tiered && row.tier ? row.tier.output : row.output;
  const cacheRead = row.cache_read ?? inRate;
  const cacheWrite = row.cache_write ?? inRate;
  const fresh = usage.input_tokens - usage.cache_read_tokens - usage.cache_write_tokens;
  const micro =
    fresh * inRate +
    usage.cache_read_tokens * cacheRead +
    usage.cache_write_tokens * cacheWrite +
    usage.output_tokens * outRate;
  return roundUsd(micro / 1_000_000);
}

/** R4: refuse a table older than `stale_after_days` at `now`. */
export function assertFresh(table: PricingTable, now: string | Date): void {
  const ageDays = Math.floor((toInstant(now, "now") - dayStart(table.verified_on)) / DAY_MS);
  if (ageDays > table.stale_after_days)
    throw new StalePricingError(table.verified_on, table.stale_after_days);
}

/** Rows of one model must not overlap and only the last may be open-ended. */
export function checkRows(table: PricingTable): void {
  const issues: string[] = [];
  for (const [model, { rows }] of Object.entries(table.models)) {
    const sorted = [...rows].sort((a, b) => dayStart(a.valid_from) - dayStart(b.valid_from));
    sorted.forEach((r, i) => {
      const end = r.valid_to === null ? Infinity : dayStart(r.valid_to);
      if (end <= dayStart(r.valid_from))
        issues.push(`/models/${model}: row ${r.valid_from} ends before it starts`);
      const next = sorted[i + 1];
      if (next && dayStart(next.valid_from) < end)
        issues.push(`/models/${model}: rows ${r.valid_from} and ${next.valid_from} overlap`);
    });
  }
  if (issues.length) throw new ValidationError(issues, "pricing table");
}
