import type { ChatMessage } from "@acervo/engine";
import { dayMs, openBalances, type Invoice } from "./ledger";

export type PromiseStatus = "broken" | "pending" | "settled" | "undated";

/** A customer's payment promise, cited by message id and line (M2-R3). */
export interface PaymentPromise {
  messageId: string;
  lineNo: number;
  author: string;
  client: string | null;
  /** The message text, verbatim. */
  quote: string;
  promisedDate: string | null;
  status: PromiseStatus;
}

const VERBS = new Set(["pago", "deposito", "transfiero", "abono", "cancelo", "yapeo"]);
/** "el pago", "su pago": the noun, not a promise. */
const DETERMINERS = new Set(["el", "su", "tu", "un", "del", "al", "mi", "de"]);
const PREFIX = /^(bodega|minimarket|tienda|comercial|distribuidora|botica)\s+/;
const WEEKDAYS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const DAY_MS = 86_400_000;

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

function hasPromiseVerb(text: string): boolean {
  if (/[¿?]/.test(text)) return false;
  const w = words(text);
  return w.some((x, i) => VERBS.has(x) && !DETERMINERS.has(w[i - 1] ?? ""));
}

interface ClientKey {
  name: string;
  full: string;
  alias: string | null;
}

function clientKeys(invoices: Invoice[]): ClientKey[] {
  return [...new Set(invoices.map((i) => i.client))].map((name) => {
    const full = phrase(name);
    const short = full.trim().replace(PREFIX, "");
    return { name, full, alias: short !== full.trim() ? ` ${short} ` : null };
  });
}

/** Author first (name or alias), then the text (name, then alias). */
function matchClient(msg: ChatMessage, keys: ClientKey[]): string | null {
  const author = phrase(msg.author);
  const byAuthor = keys.find((k) => author === k.full || author === k.alias);
  if (byAuthor) return byAuthor.name;
  const text = phrase(msg.text);
  return (
    keys.find((k) => text.includes(k.full))?.name ??
    keys.find((k) => k.alias !== null && text.includes(k.alias))?.name ??
    null
  );
}

const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Resolves the promised day against the message's calendar day (M2-R3). */
function promisedDate(text: string, msgDay: string): string | null {
  const base = dayMs(msgDay) as number;
  const dm = /(?<!\d)(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?!\d)/.exec(text);
  if (dm) {
    const pad = (s: string) => s.padStart(2, "0");
    const year = dm[3] ?? msgDay.slice(0, 4);
    const monthDay = `-${pad(dm[2]!)}-${pad(dm[1]!)}`;
    const ms = dayMs(year + monthDay);
    if (ms === null) return null;
    // A bare dd/mm earlier than the message means next year's day (29/02 may not exist then).
    if (dm[3] === undefined && ms < base) {
      const next = `${Number(year) + 1}${monthDay}`;
      return dayMs(next) === null ? null : next;
    }
    return year + monthDay;
  }
  const p = phrase(text);
  if (p.includes(" pasado manana ")) return iso(base + 2 * DAY_MS);
  if (p.includes(" hoy ")) return msgDay;
  if (p.includes(" manana ")) return iso(base + DAY_MS);
  const w = words(text);
  const target = WEEKDAYS.findIndex((d) => w.includes(d));
  if (target >= 0) {
    const ahead = (target - new Date(base).getUTCDay() + 7) % 7 || 7;
    return iso(base + ahead * DAY_MS);
  }
  return null;
}

/** M2-R3, M2-R4: payment promises in text messages, linked to ledger clients and graded. */
export function findPaymentPromises(
  msgs: ChatMessage[],
  invoices: Invoice[],
  today: string,
): PaymentPromise[] {
  const keys = clientKeys(invoices);
  const balances = openBalances(invoices);
  const out: PaymentPromise[] = [];
  for (const msg of msgs) {
    if (msg.kind !== "text" || !hasPromiseVerb(msg.text)) continue;
    const client = matchClient(msg, keys);
    const date = promisedDate(msg.text, msg.ts.slice(0, 10));
    let status: PromiseStatus;
    if (client !== null && (balances.get(client) ?? 0) <= 0) status = "settled";
    else if (date === null) status = "undated";
    else if (date < today) status = "broken";
    else status = "pending";
    out.push({
      messageId: msg.id,
      lineNo: msg.lineNo,
      author: msg.author,
      client,
      quote: msg.text,
      promisedDate: date,
      status,
    });
  }
  return out;
}
