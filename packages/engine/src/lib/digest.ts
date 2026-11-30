import type { Contradiction } from "@/data/ledger";
import { formatDay } from "@/lib/dates";
import { formatSoles, totalAtRisk } from "@/lib/money";

export const DIGEST_MAX = 1000;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** R31: plain text for WhatsApp, at most 1,000 characters. Bolete never sends it. */
export function buildDigest(o: {
  items: Contradiction[];
  promises: number;
  overdue: number;
  oversold: number;
  /** ISO date. */
  date: string;
}): string {
  const items = o.items.slice(0, 3);
  const risk = totalAtRisk(items);
  const head = `Resumen del ${formatDay(o.date)} · Bolete`;
  const tail = [
    `${count(o.promises, "promesa abierta", "promesas abiertas")}, ${count(o.overdue, "pedido vencido", "pedidos vencidos")}, ${count(o.oversold, "producto sobrevendido", "productos sobrevendidos")}.`,
    risk !== null ? `En riesgo: ${formatSoles(risk)}.` : "",
  ].filter(Boolean);
  const budget = DIGEST_MAX - [head, ...tail].join("\n").length - items.length * 40 - 40;
  const each = items.length ? Math.max(40, Math.floor(budget / items.length)) : 0;
  const clip = (s: string) => (s.length > each ? `${s.slice(0, each - 1).trimEnd()}…` : s);
  const lines = items.length
    ? items.map(
        (c, i) =>
          `${i + 1}. ${clip(c.summary)} (chat línea ${c.chat.line}, planilla fila ${c.sheet.row})`,
      )
    : ["Sin contradicciones entre el chat y la planilla."];
  return [head, ...lines, ...tail].join("\n").slice(0, DIGEST_MAX);
}
