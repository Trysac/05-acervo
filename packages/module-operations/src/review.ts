import type { MeterPort, Review, ReviewRepository, Session } from "@acervo/core";
import type { Contradiction, LlmPort, OpenPromise, Overdue, Oversold } from "@acervo/engine";

export interface OperationsFindings {
  promptId: string | null;
  contradictions: Contradiction[];
  oversold: Oversold[];
  overdue: Overdue[];
  openPromises: OpenPromise[];
}

export type OperationsReview = Review<OperationsFindings>;

export interface OperationsDeps {
  llm: LlmPort;
  /** `gen_ai.provider.name` for metered calls: "demo" or "gcp.gemini". */
  llmProvider: string;
  reviews: ReviewRepository;
  meter: MeterPort;
  now(): Date;
  newId(): string;
}

export interface OperationsInput {
  chatText: string;
  sheetCsv: string;
  /** `YYYY-MM-DD` used for overdue deliveries; defaults to `now()`'s UTC date. */
  today?: string;
}

/**
 * R5–R9: plan limit, parse, budget gate, contradictions via the LLM (metered), deterministic
 * findings, persist. The tenant comes only from `session`.
 */
export async function runOperationsReview(
  _deps: OperationsDeps,
  _session: Session,
  _input: OperationsInput,
): Promise<OperationsReview> {
  throw new Error("not implemented");
}
