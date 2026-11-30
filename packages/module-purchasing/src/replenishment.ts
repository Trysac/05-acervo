import { DAY_MS, dayMs, invalid, type Item, type Sale } from "./inventory";
import type { LeadTimeQuote } from "./leadtimes";

/** Units per day over the trailing window, and the sales rows it was summed from. */
export interface Demand {
  perDay: number;
  rows: number[];
}

export type LeadSource =
  { kind: "sheet"; rowNo: number } | { kind: "chat"; lineNo: number; messageId: string };

export interface Suggestion {
  sku: string;
  product: string;
  supplier: string;
  stock: number;
  dailyDemand: number;
  leadDays: number;
  leadSource: LeadSource;
  reorderPoint: number;
  daysOfCover: number;
  qty: number;
  urgency: "stockout" | "reorder";
  inventoryRow: number;
  salesRows: number[];
}

/** ADR 0009: trailing window, safety stock and review cycle, in days. */
const WINDOW = 28;
const SAFETY = 3;
const CYCLE = 14;

/** ceil(n / 100) for a non-negative integer, exact (no float drift). */
const ceilCents = (n: number): number => Math.floor((n + 99) / 100);

/** M3-R2: demand per SKU over the 28 days before `today` (today excluded), rounded to cents. */
export function dailyDemand(sales: Sale[], today: string): Map<string, Demand> {
  const end = dayMs(today);
  if (end === null) throw invalid();
  const start = end - WINDOW * DAY_MS;
  const sums = new Map<string, { qty: number; rows: number[] }>();
  for (const s of sales) {
    const ms = dayMs(s.date) as number;
    if (ms < start || ms >= end) continue;
    const acc = sums.get(s.sku) ?? { qty: 0, rows: [] };
    acc.qty += s.qty;
    acc.rows.push(s.rowNo);
    sums.set(s.sku, acc);
  }
  const out = new Map<string, Demand>();
  for (const [sku, { qty, rows }] of sums) {
    out.set(sku, { perDay: Math.round((qty * 100) / WINDOW) / 100, rows });
  }
  return out;
}

/**
 * M3-R4, M3-R5: the latest chat quote overrides the sheet lead time. Every figure is computed
 * in hundredths so `ceil` never lands one unit high on a float artefact.
 */
export function suggestReplenishment(
  items: Item[],
  sales: Sale[],
  quotes: LeadTimeQuote[],
  today: string,
): Suggestion[] {
  const demand = dailyDemand(sales, today);
  const latest = new Map<string, LeadTimeQuote>();
  for (const q of quotes) {
    const prev = latest.get(q.sku);
    if (!prev || q.lineNo >= prev.lineNo) latest.set(q.sku, q);
  }
  const out: Suggestion[] = [];
  for (const it of items) {
    const d = demand.get(it.sku);
    const dc = d ? Math.round(d.perDay * 100) : 0;
    if (!d || dc === 0) continue;
    const q = latest.get(it.sku);
    const lead = q ? q.days : it.leadDays;
    const reorderPoint = ceilCents(dc * (lead + SAFETY));
    if (it.stock > reorderPoint) continue;
    const need = ceilCents(dc * (lead + SAFETY + CYCLE)) - it.stock;
    out.push({
      sku: it.sku,
      product: it.product,
      supplier: it.supplier,
      stock: it.stock,
      dailyDemand: dc / 100,
      leadDays: lead,
      leadSource: q
        ? { kind: "chat", lineNo: q.lineNo, messageId: q.messageId }
        : { kind: "sheet", rowNo: it.rowNo },
      reorderPoint,
      daysOfCover: Math.floor((it.stock * 100) / dc),
      qty: Math.max(1, Math.ceil(need / it.lot)) * it.lot,
      urgency: it.stock * 100 < dc * lead ? "stockout" : "reorder",
      inventoryRow: it.rowNo,
      salesRows: d.rows,
    });
  }
  const rank = (s: Suggestion) => (s.urgency === "stockout" ? 0 : 1);
  return out.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      a.daysOfCover - b.daysOfCover ||
      (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0),
  );
}
