import type { Review, ReviewRepository, Session } from "@acervo/core";
import type { LeadTimeQuote } from "./leadtimes";
import type { Suggestion } from "./replenishment";

export interface PurchasingFindings {
  quotes: LeadTimeQuote[];
  suggestions: Suggestion[];
}

export type PurchasingReview = Review<PurchasingFindings>;

export interface PurchasingDeps {
  reviews: ReviewRepository;
  now(): Date;
  newId(): string;
}

export interface PurchasingInput {
  inventoryCsv: string;
  salesCsv: string;
  chatText: string;
  /** `YYYY-MM-DD`; defaults to `now()`'s UTC date. */
  today?: string;
}

export async function runPurchasingReview(
  _deps: PurchasingDeps,
  _session: Session,
  _input: PurchasingInput,
): Promise<PurchasingReview> {
  throw new Error("not implemented");
}
