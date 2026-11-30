import type { ChatMessage } from "@acervo/engine";
import { fold, isProcedureLine, type ManualEntry, type Step } from "@acervo/module-processes";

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

/** Folded Spanish words that carry no topic (ADR 0012). */
const STOP = new Set(
  (
    "como cual cuales cuando donde debo debe deben tengo tiene tienen hacer hago hace hacen " +
    "para esto esta este estos estas esos esas pero porque sobre entre desde hasta todo todos " +
    "toda todas cada otro otros otra otras unos unas algo quien quienes aqui ahora antes " +
    "despues luego primero finalmente tambien solo bien hola gracias favor puedo puede " +
    "siempre nunca cuanto cuantos cuanta cuantas mucho muchos poco nuevo nueva ayer manana " +
    "tarde temprano paso pasos procedimiento proceso instructivo"
  ).split(" "),
);

const MIN_SCORE = 2;
const MIN_SHARED = 2;
const MAX_CASES = 3;

/** M6-R1: the distinct stems of `text`, in order of appearance. */
export function stems(text: string): string[] {
  const out = new Set<string>();
  for (const word of fold(text).split(/[^\p{L}\p{N}]+/u)) {
    if (word.length < 4 || STOP.has(word)) continue;
    out.add((word.endsWith("s") ? word.slice(0, -1) : word).slice(0, 5));
  }
  return [...out];
}

const overlap = (a: string[], b: Set<string>) => a.filter((s) => b.has(s)).length;

function bestProcedure(question: string, manual: ManualEntry[]): ManualEntry | null {
  const q = stems(question);
  let best: ManualEntry | null = null;
  let bestScore = MIN_SCORE - 1;
  // The manual is sorted by key, so a strict > keeps the smallest key on a tie.
  for (const entry of manual) {
    const title = new Set(stems(entry.title));
    const steps = new Set(entry.steps.flatMap((s) => stems(s.text)).filter((s) => !title.has(s)));
    const score = 2 * overlap(q, title) + overlap(q, steps);
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }
  return best;
}

function findCases(entry: ManualEntry, msgs: ChatMessage[]): Case[] {
  const vocab = new Set([...stems(entry.title), ...entry.steps.flatMap((s) => stems(s.text))]);
  return msgs
    .filter((m) => m.kind === "text" && !m.text.split("\n").some(isProcedureLine))
    .map((m) => ({ m, shared: overlap(stems(m.text), vocab) }))
    .filter((c) => c.shared >= MIN_SHARED)
    .sort((a, b) => b.shared - a.shared || a.m.lineNo - b.m.lineNo)
    .slice(0, MAX_CASES)
    .map(({ m }) => ({ author: m.author, messageId: m.id, lineNo: m.lineNo, quote: m.text }));
}

/** M6-R2–R4: the best manual procedure for `question`, with real cases from `msgs`. */
export function answerOnboarding(
  question: string,
  manual: ManualEntry[],
  msgs: ChatMessage[],
): OnboardingAnswer {
  if (manual.length === 0) return { status: "unanswered", reason: "no_manual" };
  const entry = bestProcedure(question, manual);
  if (!entry) return { status: "unanswered", reason: "no_match" };
  const { key, title, version, author, lineNo, steps } = entry;
  return {
    status: "answered",
    procedure: { key, title, version, author, lineNo },
    steps,
    cases: findCases(entry, msgs),
  };
}
