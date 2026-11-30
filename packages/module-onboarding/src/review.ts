import {
  AppError,
  PLANS,
  startOfUtcDay,
  type Review,
  type ReviewRepository,
  type Session,
} from "@acervo/core";
import { parseChatExport, type ChatMessage } from "@acervo/engine";
import { getManual } from "@acervo/module-processes";
import { answerOnboarding, type OnboardingAnswer } from "./answer";

export interface OnboardingFindings {
  question: string;
  answer: OnboardingAnswer;
}

export type OnboardingReview = Review<OnboardingFindings>;

export interface OnboardingDeps {
  reviews: ReviewRepository;
  now(): Date;
  newId(): string;
}

export interface OnboardingInput {
  question: string;
  /** The team chat to draw real cases from; optional. */
  chatText?: string;
}

export const MAX_ONBOARDING_QUESTION_CHARS = 500;

const MODULE = "onboarding";
const invalid = () => new AppError("input.invalid");

function parseChat(text: string | undefined): ChatMessage[] {
  if (text === undefined) return [];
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
 * M6-R5, R6: one question → one saved review, within the shared daily quota (ADR 0012).
 * Rule-based, so no LLM and no meter. The tenant comes only from `session`.
 */
export async function runOnboardingReview(
  deps: OnboardingDeps,
  session: Session,
  input: OnboardingInput,
): Promise<OnboardingReview> {
  const question = input.question;
  if (question.trim() === "" || question.length > MAX_ONBOARDING_QUESTION_CHARS) throw invalid();
  const msgs = parseChat(input.chatText);

  const { tenantId } = session;
  const now = deps.now();
  const limit = PLANS[session.plan].reviewsPerDay;
  const answer = answerOnboarding(question, await getManual(deps, session), msgs);
  const answered = answer.status === "answered";
  const review: OnboardingReview = {
    id: deps.newId(),
    tenantId,
    module: MODULE,
    createdAt: now.toISOString(),
    source: "live",
    costUsd: 0,
    counts: {
      answered: answered ? 1 : 0,
      steps: answered ? answer.steps.length : 0,
      cases: answered ? answer.cases.length : 0,
    },
    findings: { question, answer },
  };

  if (!(await deps.reviews.saveWithinLimit(tenantId, review, startOfUtcDay(now), limit))) {
    throw new AppError("plan.limit_reached", { limit });
  }
  return review;
}
