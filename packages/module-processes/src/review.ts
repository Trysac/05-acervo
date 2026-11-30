import {
  AppError,
  PLANS,
  startOfUtcDay,
  type Review,
  type ReviewRepository,
  type Session,
} from "@acervo/core";
import { parseChatExport, type ChatMessage } from "@acervo/engine";
import { buildManual, type HistoryEntry, type ManualEntry } from "./manual";
import { extractProcedures } from "./procedures";

export interface ProcessesFindings {
  procedures: ManualEntry[];
}

export type ProcessesReview = Review<ProcessesFindings>;

export interface ProcessesDeps {
  reviews: ReviewRepository;
  now(): Date;
  newId(): string;
}

export interface ProcessesInput {
  chatText: string;
}

const MODULE = "processes";
const invalid = () => new AppError("input.invalid");

function parseChat(text: string): ChatMessage[] {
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

/** The tenant's processes reviews in save order; soft-deleted ones are already excluded. */
async function history(deps: ProcessesDeps, tenantId: string): Promise<HistoryEntry[]> {
  const reviews = await deps.reviews.list(tenantId);
  return reviews
    .filter((r) => r.module === MODULE)
    .reverse()
    .map((r) => ({
      reviewId: r.id,
      createdAt: r.createdAt,
      // A row without procedures (an older or foreign shape) adds nothing instead of failing the manual.
      procedures: (r.findings as Partial<ProcessesFindings> | undefined)?.procedures ?? [],
    }));
}

/**
 * M4-R5, R7: rule-based, so no LLM and no meter; saved within the shared daily quota (ADR 0010).
 * The tenant comes only from `session`.
 */
export async function runProcessesReview(
  deps: ProcessesDeps,
  session: Session,
  input: ProcessesInput,
): Promise<ProcessesReview> {
  const { tenantId } = session;
  const now = deps.now();
  const createdAt = now.toISOString();
  const limit = PLANS[session.plan].reviewsPerDay;

  const procedures = extractProcedures(parseChat(input.chatText));
  const id = deps.newId();
  const keys = new Set(procedures.map((p) => p.key));
  const versioned = buildManual([
    ...(await history(deps, tenantId)),
    { reviewId: id, createdAt, procedures },
  ]).filter((e) => keys.has(e.key));

  const review: ProcessesReview = {
    id,
    tenantId,
    module: MODULE,
    createdAt,
    source: "live",
    costUsd: 0,
    counts: {
      procedures: versioned.length,
      steps: versioned.reduce((n, e) => n + e.steps.length, 0),
      new: versioned.filter((e) => e.status === "new").length,
      updated: versioned.filter((e) => e.status === "updated").length,
      untranscribed: versioned.reduce((n, e) => n + e.untranscribed.length, 0),
    },
    findings: { procedures: versioned },
  };

  if (!(await deps.reviews.saveWithinLimit(tenantId, review, startOfUtcDay(now), limit))) {
    throw new AppError("plan.limit_reached", { limit });
  }
  return review;
}

/** M4-R4, R6: the session tenant's manual; reading it never counts against the quota. */
export async function getManual(deps: ProcessesDeps, session: Session): Promise<ManualEntry[]> {
  return buildManual(await history(deps, session.tenantId));
}
