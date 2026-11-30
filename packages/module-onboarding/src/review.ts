import type { Review, ReviewRepository, Session } from "@acervo/core";
import type { OnboardingAnswer } from "./answer";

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

/** M6-R5, R6: one question → one saved review, within the shared daily quota (ADR 0012). */
export async function runOnboardingReview(
  _deps: OnboardingDeps,
  _session: Session,
  _input: OnboardingInput,
): Promise<OnboardingReview> {
  throw new Error("not implemented");
}
