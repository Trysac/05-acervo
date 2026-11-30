import type { ChatMessage, SheetRow } from "./types";

/** A sheet row whose delivery date passed with no sign in the chat that it arrived (R30). */
export interface Overdue {
  rowNo: number;
  sku: string;
  product: string;
  client?: string;
  /** ISO date from the sheet. */
  dueDate: string;
  /** Deterministic rule: always an assumption. */
  confidence: "supuesto";
  lastMention: {
    messageId: string;
    lineNo: number;
    author: string;
    ts: string;
    quote: string;
  } | null;
}

const DELIVERED = /\b(entregad[oa]s?|lleg[óo]|llegaron|recibid[oa]s?|recibimos|ya est[áa])\b/i;

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** "2026-11-27" or "27/11/2026" -> "2026-11-27"; undefined for anything else. */
export function toIsoDate(s: string): string | undefined {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s.trim());
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  if (dmy) return `${dmy[3]}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`;
  return undefined;
}

const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** `today` is injected so tests and mock dates are stable. */
export function findOverdue(rows: SheetRow[], msgs: ChatMessage[], today: Date): Overdue[] {
  const todayIso = isoOf(today);
  const texts = msgs.filter((m) => m.kind === "text");
  const out: Overdue[] = [];
  for (const r of rows) {
    const due = r.promisedDate ? toIsoDate(r.promisedDate) : undefined;
    if (!due || due >= todayIso) continue;
    const needles = [r.client, r.sku, r.product].filter(Boolean).map((s) => norm(s as string));
    const about = texts.filter((m) =>
      needles.some((n) => norm(m.text).includes(n) || norm(m.author).includes(n)),
    );
    const arrived = about.some((m) => m.ts.slice(0, 10) >= due && DELIVERED.test(m.text));
    if (arrived) continue;
    const last = about[about.length - 1];
    out.push({
      rowNo: r.rowNo,
      sku: r.sku,
      product: r.product,
      ...(r.client ? { client: r.client } : {}),
      dueDate: due,
      confidence: "supuesto",
      lastMention: last
        ? {
            messageId: last.id,
            lineNo: last.lineNo,
            author: last.author,
            ts: last.ts,
            quote: last.text.replace(/\s+/g, " ").trim(),
          }
        : null,
    });
  }
  return out;
}
