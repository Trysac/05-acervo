import {
  AppError,
  PLANS,
  startOfUtcDay,
  type Review,
  type ReviewRepository,
  type Session,
} from "@acervo/core";
import { parseChatExport, type ChatMessage } from "@acervo/engine";
import { dayMs, invalid, parseInventoryCsv, parseSalesCsv } from "./inventory";
import { findLeadTimeQuotes, type LeadTimeQuote } from "./leadtimes";
import { suggestReplenishment, type Suggestion } from "./replenishment";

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
  /** Supplier chat export; may be empty, then every lead time comes from the sheet. */
  chatText: string;
  /** `YYYY-MM-DD`; defaults to `now()`'s UTC date. */
  today?: string;
}

const MODULE = "purchasing";

function parseChat(text: string): ChatMessage[] {
  if (text.trim() === "") return [];
  let msgs: ChatMessage[];
  try {
    msgs = parseChatExport(text);
  } catch {
    // The engine's parse errors carry Spanish copy for Bolete's UI; the API answers with the catalog.
    throw invalid();
  }
  if (msgs.length === 0) throw invalid();
  return msgs;
}

/**
 * M3-R7: rule-based, so no LLM and no meter; saved within the shared daily quota (ADR 0009).
 * The tenant comes only from `session`.
 */
export async function runPurchasingReview(
  deps: PurchasingDeps,
  session: Session,
  input: PurchasingInput,
): Promise<PurchasingReview> {
  const { tenantId } = session;
  const now = deps.now();
  const createdAt = now.toISOString();
  const today = input.today ?? createdAt.slice(0, 10);
  if (dayMs(today) === null) throw invalid();
  const limit = PLANS[session.plan].reviewsPerDay;

  const items = parseInventoryCsv(input.inventoryCsv);
  const sales = parseSalesCsv(input.salesCsv);
  const quotes = findLeadTimeQuotes(parseChat(input.chatText), items);
  const suggestions = suggestReplenishment(items, sales, quotes, today);

  const review: PurchasingReview = {
    id: deps.newId(),
    tenantId,
    module: MODULE,
    createdAt,
    source: "live",
    costUsd: 0,
    counts: {
      items: items.length,
      quotes: quotes.length,
      suggestions: suggestions.length,
      stockouts: suggestions.filter((s) => s.urgency === "stockout").length,
    },
    findings: { quotes, suggestions },
  };

  if (!(await deps.reviews.saveWithinLimit(tenantId, review, startOfUtcDay(now), limit))) {
    throw new AppError("plan.limit_reached", { limit });
  }
  return review;
}
