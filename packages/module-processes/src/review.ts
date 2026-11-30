import type { Review, ReviewRepository, Session } from "@acervo/core";
import type { ManualEntry } from "./manual";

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

/** M4-R5, R7: rule-based, no LLM, no meter; saved within the shared daily quota (ADR 0010). */
export async function runProcessesReview(
  _deps: ProcessesDeps,
  _session: Session,
  _input: ProcessesInput,
): Promise<ProcessesReview> {
  throw new Error("not implemented");
}

/** M4-R4, R6: the session tenant's manual; reading it never counts against the quota. */
export async function getManual(_deps: ProcessesDeps, _session: Session): Promise<ManualEntry[]> {
  throw new Error("not implemented");
}
