import { costOf } from "./vendor/medidor/cost.ts";
import { NoPriceError, UnknownModelError } from "./vendor/medidor/errors.ts";
import type { PricingTable } from "./vendor/medidor/types.ts";
import pricing from "./vendor/medidor/pricing.json";

const TABLE = pricing as unknown as PricingTable;

export interface PriceCallInput {
  model: string;
  tokensIn: number;
  tokensOut: number;
  /** The call's time; picks the dated price row. */
  at: string | Date;
  /** The provider's own reported cost, used as is when given. */
  costUsd?: number;
}

export interface PricedCall {
  costUsd: number;
  /** False when no table row priced the call (unknown model, or a time before the table). */
  priced: boolean;
}

/**
 * M5-R1, ADR 0011: provider cost first, then Medidor's dated table (vendored at 3010fa1).
 * No price row costs 0 instead of failing the answer; invalid usage still throws.
 */
export function priceCall(input: PriceCallInput): PricedCall {
  if (input.costUsd !== undefined) return { costUsd: input.costUsd, priced: true };
  const usage = {
    input_tokens: input.tokensIn,
    output_tokens: input.tokensOut,
    cache_read_tokens: 0,
    cache_write_tokens: 0,
  };
  try {
    return { costUsd: costOf(usage, input.model, input.at, TABLE), priced: true };
  } catch (e) {
    if (e instanceof UnknownModelError || e instanceof NoPriceError) {
      return { costUsd: 0, priced: false };
    }
    throw e;
  }
}
