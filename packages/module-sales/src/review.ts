import {
  AppError,
  PLANS,
  startOfUtcDay,
  type Reminder,
  type ReminderRepository,
  type Review,
  type ReviewRepository,
  type Session,
} from "@acervo/core";
import { parseChatExport, type ChatMessage } from "@acervo/engine";
import { draftReminders } from "./drafts";
import { findDebtors, parseLedgerCsv, type Debtor, type Invoice } from "./ledger";
import { findPaymentPromises, type PaymentPromise } from "./promises";

export interface SalesFindings {
  debtors: Debtor[];
  promises: PaymentPromise[];
  reminderIds: string[];
}

export type SalesReview = Review<SalesFindings>;

export interface SalesDeps {
  reviews: ReviewRepository;
  reminders: ReminderRepository;
  now(): Date;
  newId(): string;
}

export interface SalesInput {
  chatText: string;
  ledgerCsv: string;
  /** `YYYY-MM-DD` for aging and broken promises; defaults to `now()`'s UTC date. */
  today?: string;
}

const MODULE = "sales";

function parseInput(input: SalesInput): { msgs: ChatMessage[]; invoices: Invoice[] } {
  let msgs: ChatMessage[];
  try {
    msgs = parseChatExport(input.chatText);
  } catch {
    // The engine's parse errors carry Spanish copy for Bolete's UI; the API answers with the catalog.
    throw new AppError("input.invalid");
  }
  if (msgs.length === 0) throw new AppError("input.invalid");
  return { msgs, invoices: parseLedgerCsv(input.ledgerCsv) };
}

/**
 * M2-R5, M2-R9: rule-based, so no LLM and no meter. The review is saved within the shared
 * daily quota first; its drafts are stored only once the review exists (ADR 0008).
 * The tenant comes only from `session`.
 */
export async function runSalesReview(
  deps: SalesDeps,
  session: Session,
  input: SalesInput,
): Promise<SalesReview> {
  const { tenantId } = session;
  const now = deps.now();
  const createdAt = now.toISOString();
  const today = input.today ?? createdAt.slice(0, 10);
  const limit = PLANS[session.plan].reviewsPerDay;

  const { msgs, invoices } = parseInput(input);
  const debtors = findDebtors(invoices, today);
  const promises = findPaymentPromises(msgs, invoices, today);
  const drafts = draftReminders(debtors, promises, session.locale);

  const reviewId = deps.newId();
  const reminders: Reminder[] = drafts.map((d) => ({
    ...d,
    id: deps.newId(),
    tenantId,
    reviewId,
    createdAt,
    status: "draft",
  }));
  const review: SalesReview = {
    id: reviewId,
    tenantId,
    module: MODULE,
    createdAt,
    source: "live",
    costUsd: 0,
    counts: {
      debtors: debtors.length,
      promises: promises.length,
      brokenPromises: promises.filter((p) => p.status === "broken").length,
      reminders: reminders.length,
    },
    findings: { debtors, promises, reminderIds: reminders.map((r) => r.id) },
  };

  if (!(await deps.reviews.saveWithinLimit(tenantId, review, startOfUtcDay(now), limit))) {
    throw new AppError("plan.limit_reached", { limit });
  }
  await deps.reminders.saveMany(tenantId, reminders);
  return review;
}
