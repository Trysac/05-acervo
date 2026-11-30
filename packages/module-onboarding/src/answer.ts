import type { ChatMessage } from "@acervo/engine";
import type { ManualEntry, Step } from "@acervo/module-processes";

/** A real case from the team chat, cited by message id and chat line (M6-R4). */
export interface Case {
  author: string;
  messageId: string;
  lineNo: number;
  /** The message text, verbatim. */
  quote: string;
}

export type OnboardingAnswer =
  | {
      status: "answered";
      procedure: { key: string; title: string; version: number; author: string; lineNo: number };
      steps: Step[];
      cases: Case[];
    }
  | { status: "unanswered"; reason: "no_manual" | "no_match" };

/** M6-R1: the distinct stems of `text`, in order of appearance. */
export function stems(_text: string): string[] {
  throw new Error("not implemented");
}

/** M6-R2–R4: the best manual procedure for `question`, with real cases from `msgs`. */
export function answerOnboarding(
  _question: string,
  _manual: ManualEntry[],
  _msgs: ChatMessage[],
): OnboardingAnswer {
  throw new Error("not implemented");
}
