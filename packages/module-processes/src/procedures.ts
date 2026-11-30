import type { ChatMessage } from "@acervo/engine";

/** One step of a procedure, cited by message id and chat line (M4-R2). */
export interface Step {
  /** 1-based order of appearance. */
  n: number;
  /** The line without its step marker. */
  text: string;
  /** The chat line's text, verbatim. */
  quote: string;
  messageId: string;
  lineNo: number;
}

export interface MediaRef {
  messageId: string;
  lineNo: number;
}

export interface Procedure {
  key: string;
  title: string;
  author: string;
  /** The title message. */
  messageId: string;
  lineNo: number;
  steps: Step[];
  /** The author's voice notes and other media inside the procedure (M4-R3). */
  untranscribed: MediaRef[];
}

/** M4-R1–R3: procedures announced in a chat, sorted by key. */
export function extractProcedures(_msgs: ChatMessage[]): Procedure[] {
  throw new Error("not implemented");
}
