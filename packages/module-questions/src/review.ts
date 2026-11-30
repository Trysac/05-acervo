import {
  AppError,
  PLANS,
  priceCall,
  startOfUtcDay,
  type MeterPort,
  type Review,
  type ReviewRepository,
  type Session,
} from "@acervo/core";
import { dayMs, parseLedgerCsv } from "@acervo/module-sales";
import type { Answer, QuestionEnginePort } from "./engine";

export interface QuestionsFindings {
  question: string;
  answer: Answer;
}

export type QuestionsReview = Review<QuestionsFindings>;

export interface QuestionsDeps {
  engine: QuestionEnginePort;
  reviews: ReviewRepository;
  meter: MeterPort;
  now(): Date;
  newId(): string;
}

export interface QuestionsInput {
  question: string;
  ledgerCsv: string;
  /** ISO day; defaults to the UTC date of now(). */
  today?: string;
}

const MODULE = "questions";
export const MAX_QUESTION_CHARS = 500;

/**
 * M5-R7, R8: one question → one saved review, within the shared daily quota.
 * Each engine call is metered and priced with Medidor at the call time (ADR 0011);
 * once today's AI budget is spent the engine is not called. The tenant comes only from `session`.
 */
export async function runQuestionsReview(
  deps: QuestionsDeps,
  session: Session,
  input: QuestionsInput,
): Promise<QuestionsReview> {
  const { tenantId } = session;
  const now = deps.now();
  const nowIso = now.toISOString();
  const dayStart = startOfUtcDay(now);
  const limits = PLANS[session.plan];

  const today = input.today ?? nowIso.slice(0, 10);
  if (
    input.question.trim().length === 0 ||
    input.question.length > MAX_QUESTION_CHARS ||
    dayMs(today) === null
  ) {
    throw new AppError("input.invalid");
  }
  parseLedgerCsv(input.ledgerCsv);

  const limitReached = () => new AppError("plan.limit_reached", { limit: limits.reviewsPerDay });
  // Early check spares the engine call; saveWithinLimit below is the atomic guard.
  if ((await deps.reviews.countSince(tenantId, dayStart)) >= limits.reviewsPerDay) {
    throw limitReached();
  }

  let answer: Answer;
  let costUsd = 0;
  // S-2: the early check spares the hold; the hold is the atomic budget guard.
  const hold =
    (await deps.meter.spentSince(tenantId, dayStart)) >= limits.aiDailyBudgetUsd
      ? null
      : await deps.meter.reserve(
          tenantId,
          nowIso,
          limits.aiCallReserveUsd,
          dayStart,
          limits.aiDailyBudgetUsd,
        );
  if (hold === null) {
    answer = { status: "unanswered", reason: "budget_exhausted" };
  } else {
    let res;
    try {
      res = await deps.engine.answer({
        question: input.question,
        ledgerCsv: input.ledgerCsv,
        today,
      });
    } catch (e) {
      await deps.meter.release(tenantId, hold);
      throw e;
    }
    const u = res.usage;
    costUsd = priceCall({
      model: u.model,
      tokensIn: u.tokensIn,
      tokensOut: u.tokensOut,
      at: nowIso,
      ...(u.costUsd !== undefined ? { costUsd: u.costUsd } : {}),
    }).costUsd;
    await deps.meter.settle(tenantId, hold, {
      ts: nowIso,
      "gen_ai.provider.name": u.provider,
      "gen_ai.operation.name": "chat",
      "gen_ai.request.model": u.model,
      "gen_ai.usage.input_tokens": u.tokensIn,
      "gen_ai.usage.output_tokens": u.tokensOut,
      "acervo.cost_usd": costUsd,
      "acervo.latency_ms": u.latencyMs,
    });
    answer = res.answer;
  }

  const review: QuestionsReview = {
    id: deps.newId(),
    tenantId,
    module: MODULE,
    createdAt: nowIso,
    source: "live",
    costUsd,
    counts: {
      answered: answer.status === "answered" ? 1 : 0,
      citations: answer.status === "answered" ? answer.citations.length : 0,
    },
    findings: { question: input.question, answer },
  };
  if (!(await deps.reviews.saveWithinLimit(tenantId, review, dayStart, limits.reviewsPerDay))) {
    throw limitReached();
  }
  return review;
}
