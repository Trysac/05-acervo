import type { ChatMessage } from "@acervo/engine";
import { DAY_MS, dayMs, type Item } from "./inventory";

/** A supplier's delivery delay for one SKU, cited by message id and line (M3-R3). */
export interface LeadTimeQuote {
  messageId: string;
  lineNo: number;
  author: string;
  sku: string;
  /** The message text, verbatim. */
  quote: string;
  days: number;
}

const VERBS = new Set([
  "llega",
  "llegan",
  "entrega",
  "entregan",
  "entregamos",
  "despacho",
  "despachamos",
  "demora",
  "demoran",
  "tarda",
  "tardan",
]);
const NUMBERS: Record<string, number> = {
  un: 1,
  una: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
};
const WEEKDAYS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const COUNT = `(\\d+|${Object.keys(NUMBERS).join("|")})`;
const IN_DAYS = new RegExp(` ${COUNT} dias? `);
const IN_WEEKS = new RegExp(` ${COUNT} semanas? `);

/** Lowercase, accents removed, words separated by single spaces. */
function words(s: string): string[] {
  return (
    s
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? []
  );
}

const phrase = (s: string): string => ` ${words(s).join(" ")} `;

const count = (w: string): number => NUMBERS[w] ?? Number(w);

/** Days until delivery, or null when the message names no delay. */
function delay(text: string, msgDay: string): number | null {
  const d = IN_DAYS.exec(text);
  if (d) return count(d[1]!);
  const w = IN_WEEKS.exec(text);
  if (w) return 7 * count(w[1]!);
  if (text.includes(" pasado manana ")) return 2;
  if (text.includes(" manana ")) return 1;
  const target = WEEKDAYS.findIndex((day) => text.includes(` ${day} `));
  if (target === -1) return null;
  const dow = new Date(dayMs(msgDay) as number).getUTCDay();
  return (target - dow + 7) % 7 || 7;
}

/**
 * M3-R3: a text message with a SKU (code or full product name), a delivery verb and a delay
 * yields one quote per SKU it names, in the order they appear. Questions never count.
 */
export function findLeadTimeQuotes(msgs: ChatMessage[], items: Item[]): LeadTimeQuote[] {
  const keys = items.map((it) => ({ sku: it.sku, names: [phrase(it.sku), phrase(it.product)] }));
  const out: LeadTimeQuote[] = [];
  for (const msg of msgs) {
    if (msg.kind !== "text" || /[¿?]/.test(msg.text)) continue;
    if (!words(msg.text).some((w) => VERBS.has(w))) continue;
    const text = phrase(msg.text);
    const days = delay(text, msg.ts.slice(0, 10));
    if (days === null) continue;
    keys
      .map((k) => ({
        sku: k.sku,
        at: Math.min(
          ...k.names
            .filter((n) => n.trim() !== "")
            .map((n) => text.indexOf(n))
            .filter((i) => i >= 0),
        ),
      }))
      .filter((m) => Number.isFinite(m.at))
      .sort((a, b) => a.at - b.at)
      .forEach(({ sku }) =>
        out.push({
          messageId: msg.id,
          lineNo: msg.lineNo,
          author: msg.author,
          sku,
          quote: msg.text,
          days,
        }),
      );
  }
  return out;
}
