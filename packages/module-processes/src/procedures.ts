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

const WORD_END = String.raw`(?![\p{L}\p{N}])`;
const TITLE = new RegExp(
  String.raw`^\s*(?:procedimiento|proceso|instructivo|pasos\s+para)` + WORD_END,
  "iu",
);
const LEADING = new RegExp(String.raw`^(?:[\s:-]+|(?:de|para)` + WORD_END + ")", "iu");
const TRAILING = /[\s:.]+$/u;
const STEP = new RegExp(
  String.raw`^\s*(?:\d{1,2}[.)-]\s+|paso\s+\d{1,2}(?:\s*[:.)-])?\s+|(?:primero|segundo|tercero|luego|despu[eé]s|entonces|finalmente|por\s+[uú]ltimo|al\s+final)` +
    WORD_END +
    String.raw`[\s,:]*)`,
  "iu",
);

/** Lowercase, accents removed. */
export const fold = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function parseTitle(line: string): { title: string; key: string } | null {
  if (/[?¿]/u.test(line)) return null;
  const head = TITLE.exec(line);
  if (!head) return null;
  let rest = line.slice(head[0].length);
  for (let m = LEADING.exec(rest); m; m = LEADING.exec(rest)) rest = rest.slice(m[0].length);
  const title = rest.replace(TRAILING, "");
  const key = fold(title)
    .split(/[^a-z0-9]+/u)
    .filter((w) => w !== "")
    .join("-");
  return key === "" ? null : { title, key };
}

/** M6-R4: true for a procedure title line (M4-R1) or a step line (M4-R2). */
export function isProcedureLine(line: string): boolean {
  if (parseTitle(line) !== null) return true;
  const marker = STEP.exec(line);
  return marker !== null && line.slice(marker[0].length).trim() !== "";
}

/** Adds the step lines of `lines`, from index `from`, to `p`; returns how many it added. */
function addSteps(p: Procedure, msg: ChatMessage, lines: string[], from: number): number {
  let added = 0;
  for (let i = from; i < lines.length; i++) {
    const quote = lines[i]!;
    const marker = STEP.exec(quote);
    const text = marker ? quote.slice(marker[0].length).trim() : "";
    if (text === "") continue;
    p.steps.push({ n: p.steps.length + 1, text, quote, messageId: msg.id, lineNo: msg.lineNo + i });
    added++;
  }
  return added;
}

/** M4-R1–R3: procedures announced in a chat, sorted by key. */
export function extractProcedures(msgs: ChatMessage[]): Procedure[] {
  const byKey = new Map<string, Procedure>();
  let open: Procedure | null = null;
  const close = () => {
    if (open && open.steps.length > 0) byKey.set(open.key, open);
    open = null;
  };

  for (const msg of msgs) {
    const lines = msg.text.split("\n");
    const title = msg.kind === "text" ? parseTitle(lines[0]!) : null;
    if (title) {
      close();
      open = {
        ...title,
        author: msg.author,
        messageId: msg.id,
        lineNo: msg.lineNo,
        steps: [],
        untranscribed: [],
      };
      addSteps(open, msg, lines, 1);
    } else if (open && msg.author === open.author) {
      if (msg.kind === "media") open.untranscribed.push({ messageId: msg.id, lineNo: msg.lineNo });
      else if (msg.kind === "text" && addSteps(open, msg, lines, 0) === 0) close();
    }
  }
  close();
  return [...byKey.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
