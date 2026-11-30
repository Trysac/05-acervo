import type { ChatMessage } from "./types";

/** A message where someone said they would get back, and never wrote again (R14). */
export interface OpenPromise {
  messageId: string;
  lineNo: number;
  author: string;
  ts: string;
  quote: string;
  /** Deterministic rule, not read by a model: always an assumption. */
  confidence: "supuesto";
  draftEs: string;
}

const PROMISE =
  /\b(te|les?) (aviso|cuento|confirmo|escribo|llamo)\b|\b(reviso|confirmo|lo veo|lo averiguo|ya te digo)\b/i;

/** Promises whose author sent no text message afterwards, oldest first. */
export function findOpenPromises(msgs: ChatMessage[]): OpenPromise[] {
  const out: OpenPromise[] = [];
  msgs.forEach((m, i) => {
    if (m.kind !== "text" || !PROMISE.test(m.text)) return;
    const followedUp = msgs.slice(i + 1).some((n) => n.kind === "text" && n.author === m.author);
    if (followedUp) return;
    const quote = m.text.replace(/\s+/g, " ").trim();
    out.push({
      messageId: m.id,
      lineNo: m.lineNo,
      author: m.author,
      ts: m.ts,
      quote,
      confidence: "supuesto",
      draftEs: `Hola ${m.author}, quedaste en avisar ("${quote}"). ¿Cómo va?`,
    });
  });
  return out;
}
