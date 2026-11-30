import { AppError } from "@acervo/core";
import { sheetDelimiter, splitRecords } from "@acervo/engine";

/** One ledger row; `rowNo` is 1-based with the header as row 1, so citations match the sheet. */
export interface Invoice {
  rowNo: number;
  invoice: string;
  client: string;
  amount: number;
  issued: string;
  due: string;
  paid: number;
}

export type AgingBucket = "1-30" | "31-60" | "61-90" | "90+";

export interface Debtor {
  client: string;
  balance: number;
  daysOverdue: number;
  bucket: AgingBucket;
  rows: number[];
}

type Field = Exclude<keyof Invoice, "rowNo">;

const HEADERS: Record<string, Field> = {
  factura: "invoice",
  invoice: "invoice",
  cliente: "client",
  client: "client",
  monto: "amount",
  amount: "amount",
  emitida: "issued",
  issued: "issued",
  vence: "due",
  due: "due",
  pagado: "paid",
  paid: "paid",
};
const FIELDS: Field[] = ["invoice", "client", "amount", "issued", "due", "paid"];
const NUMBER = /^\d+(\.\d+)?$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

const invalid = () => new AppError("input.invalid");

function parseAmount(cell: string, emptyAsZero: boolean): number {
  if (cell === "" && emptyAsZero) return 0;
  if (!NUMBER.test(cell)) throw invalid();
  return Number(cell);
}

/** Epoch ms of an ISO calendar day, or null when it does not exist (2026-02-30). */
export function dayMs(iso: string): number | null {
  const m = DAY.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  return new Date(ms).toISOString().slice(0, 10) === iso ? ms : null;
}

function parseDay(cell: string): string {
  if (dayMs(cell) === null) throw invalid();
  return cell;
}

/**
 * M2-R1: strict ledger parse. Spanish or English header in any column order, `,` or `;`,
 * "." decimals only, ISO dates. Any unreadable cell rejects the whole ledger.
 */
export function parseLedgerCsv(text: string): Invoice[] {
  const records = splitRecords(text, sheetDelimiter(text));
  const header = (records[0] ?? []).map((h) => h.trim().toLowerCase());
  const idx = {} as Record<Field, number>;
  header.forEach((h, i) => {
    const f = HEADERS[h];
    if (f !== undefined && idx[f] === undefined) idx[f] = i;
  });
  if (FIELDS.some((f) => idx[f] === undefined)) throw invalid();

  const out: Invoice[] = [];
  records.slice(1).forEach((rec, i) => {
    if (rec.every((c) => c.trim() === "")) return;
    const cell = (f: Field) => (rec[idx[f]] ?? "").trim();
    const client = cell("client");
    if (client === "") throw invalid();
    out.push({
      rowNo: i + 2,
      invoice: cell("invoice"),
      client,
      amount: parseAmount(cell("amount"), false),
      issued: parseDay(cell("issued")),
      due: parseDay(cell("due")),
      paid: parseAmount(cell("paid"), true),
    });
  });
  if (out.length === 0) throw invalid();
  return out;
}

export const cents = (n: number): number => Math.round(n * 100) / 100;

function bucket(days: number): AgingBucket {
  if (days <= 30) return "1-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}

/** M2-R2: open balance of invoices due before `today`, per client, largest first. */
export function findDebtors(invoices: Invoice[], today: string): Debtor[] {
  const todayMs = dayMs(today);
  if (todayMs === null) throw invalid();
  const by = new Map<string, Debtor>();
  for (const inv of invoices) {
    const open = inv.amount - inv.paid;
    const days = Math.round((todayMs - (dayMs(inv.due) as number)) / DAY_MS);
    if (open <= 0 || days <= 0) continue;
    const d = by.get(inv.client) ?? {
      client: inv.client,
      balance: 0,
      daysOverdue: 0,
      bucket: "1-30" as AgingBucket,
      rows: [],
    };
    d.balance += open;
    d.daysOverdue = Math.max(d.daysOverdue, days);
    d.rows.push(inv.rowNo);
    by.set(inv.client, d);
  }
  return [...by.values()]
    .map((d) => ({ ...d, balance: cents(d.balance), bucket: bucket(d.daysOverdue) }))
    .filter((d) => d.balance > 0)
    .sort(
      (a, b) => b.balance - a.balance || (a.client < b.client ? -1 : a.client > b.client ? 1 : 0),
    );
}

/** Total open balance per client over every invoice, due or not (settles promises, M2-R4). */
export function openBalances(invoices: Invoice[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const inv of invoices)
    out.set(inv.client, (out.get(inv.client) ?? 0) + inv.amount - inv.paid);
  for (const [k, v] of out) out.set(k, cents(v));
  return out;
}
