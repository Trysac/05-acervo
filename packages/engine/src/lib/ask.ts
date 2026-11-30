import { parseChatExport, parseSheetCsv, type ChatMessage, type SheetRow } from "@/engine";

/**
 * R19: Ask Bolete. Only the chat lines and sheet rows that share words with the question are
 * sent (at most 30 and 20), and only citations to what was sent are kept.
 */

export const ASK_MAX_MESSAGES = 30;
export const ASK_MAX_ROWS = 20;
export const NOT_FOUND = "No lo encuentro en tus archivos.";
export const ASK_FAILED = "No pude consultar ahora. Intenta de nuevo en un momento.";

export type Citation = { lineNo: number } | { rowNo: number };
export type Answer = { answerEs: string; citations: Citation[] };
export type AskContext = { messages: ChatMessage[]; rows: SheetRow[] };
export type AskPort = (context: string, question: string) => Promise<Answer>;

const STOP = new Set(
  "que cual cuales cuanto cuanta cuantos cuantas como donde cuando quien quienes por para con sin del las los una uno unos unas este esta estos estas ese esa hay hoy tiene tengo tienen pidio pido pide dijo dice mas muy todo toda todos todas sobre entre algo nos les lo le se ya fue era son".split(
    " ",
  ),
);

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** Words of 3+ letters cut to 5, so "latas" meets "lata" and "aceites" meets "aceite". */
const stems = (s: string) =>
  new Set(
    fold(s)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOP.has(w))
      .map((w) => w.slice(0, 5)),
  );

function top<T>(items: T[], text: (t: T) => string, q: Set<string>, max: number): T[] {
  const scored = items
    .map((item, i) => {
      const words = stems(text(item));
      let score = 0;
      for (const w of q) if (words.has(w)) score++;
      return { item, i, score };
    })
    .filter((x) => x.score > 0);
  return scored
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, max)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.item);
}

export function retrieve(question: string, messages: ChatMessage[], rows: SheetRow[]): AskContext {
  const q = stems(question);
  if (q.size === 0) return { messages: [], rows: [] };
  return {
    messages: top(
      messages.filter((m) => m.kind === "text"),
      (m) => `${m.author} ${m.text}`,
      q,
      ASK_MAX_MESSAGES,
    ),
    rows: top(rows, (r) => Object.values(r.raw).join(" "), q, ASK_MAX_ROWS),
  };
}

/** The text sent to the model: "L12 author: text" and "F3 col=value · …". */
export function contextText(ctx: AskContext): string {
  const chat = ctx.messages.map((m) => `L${m.lineNo} ${m.author}: ${m.text}`);
  const sheet = ctx.rows.map(
    (r) =>
      `F${r.rowNo} ${Object.entries(r.raw)
        .filter(([, v]) => v !== "")
        .map(([k, v]) => `${k}=${v}`)
        .join(" · ")}`,
  );
  return `Chat:\n${chat.join("\n") || "(nada)"}\n\nPlanilla:\n${sheet.join("\n") || "(nada)"}`;
}

export function keepSentCitations(answer: Answer, ctx: AskContext): Answer {
  const lines = new Set(ctx.messages.map((m) => m.lineNo));
  const rowNos = new Set(ctx.rows.map((r) => r.rowNo));
  const citations = answer.citations.filter((c) =>
    "lineNo" in c ? lines.has(c.lineNo) : rowNos.has(c.rowNo),
  );
  if (citations.length === 0 || !answer.answerEs.trim())
    return { answerEs: NOT_FOUND, citations: [] };
  return { answerEs: answer.answerEs.trim(), citations };
}

export async function askBoleteLocal(
  question: string,
  chat: string,
  csv: string,
  port: AskPort,
): Promise<Answer> {
  let ctx: AskContext;
  try {
    ctx = retrieve(question, parseChatExport(chat), parseSheetCsv(csv));
  } catch {
    return { answerEs: NOT_FOUND, citations: [] };
  }
  if (ctx.messages.length === 0 && ctx.rows.length === 0)
    return { answerEs: NOT_FOUND, citations: [] };
  try {
    return keepSentCitations(await port(contextText(ctx), question), ctx);
  } catch {
    return { answerEs: ASK_FAILED, citations: [] };
  }
}
