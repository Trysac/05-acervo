import { AppError } from "@acervo/core";
import { sheetDelimiter, splitRecords } from "@acervo/engine";

/** One inventory row; `rowNo` is 1-based with the header as row 1, so citations match the sheet. */
export interface Item {
  rowNo: number;
  sku: string;
  product: string;
  stock: number;
  supplier: string;
  leadDays: number;
  lot: number;
}

/** One sales row, cited the same way. */
export interface Sale {
  rowNo: number;
  date: string;
  sku: string;
  qty: number;
}

const INTEGER = /^\d+$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
export const DAY_MS = 86_400_000;

export const invalid = () => new AppError("input.invalid");

/** Epoch ms of an ISO calendar day, or null when it does not exist (2026-02-30). */
export function dayMs(iso: string): number | null {
  const m = DAY.exec(iso);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(ms).toISOString().slice(0, 10) === iso ? ms : null;
}

function integer(cell: string, min: number): number {
  if (!INTEGER.test(cell)) throw invalid();
  const n = Number(cell);
  if (n < min) throw invalid();
  return n;
}

/**
 * Splits a sheet into rows keyed by field, Spanish or English header in any column order,
 * `,` or `;`. Blank rows are skipped; a missing column or no data row rejects the sheet.
 */
function readSheet<F extends string>(
  text: string,
  headers: Record<string, F>,
): Array<{ rowNo: number; cell: (f: F) => string }> {
  const records = splitRecords(text, sheetDelimiter(text));
  const header = (records[0] ?? []).map((h) => h.trim().toLowerCase());
  const idx = new Map<F, number>();
  header.forEach((h, i) => {
    const f = headers[h];
    if (f !== undefined && !idx.has(f)) idx.set(f, i);
  });
  if (new Set(Object.values(headers)).size !== idx.size) throw invalid();
  const rows = records
    .map((rec, i) => ({ rec, rowNo: i + 1 }))
    .slice(1)
    .filter(({ rec }) => rec.some((c) => c.trim() !== ""))
    .map(({ rec, rowNo }) => ({ rowNo, cell: (f: F) => (rec[idx.get(f) as number] ?? "").trim() }));
  if (rows.length === 0) throw invalid();
  return rows;
}

type ItemField = Exclude<keyof Item, "rowNo">;

const ITEM_HEADERS: Record<string, ItemField> = {
  sku: "sku",
  producto: "product",
  product: "product",
  stock: "stock",
  proveedor: "supplier",
  supplier: "supplier",
  plazo_dias: "leadDays",
  lead_days: "leadDays",
  lote: "lot",
  lot: "lot",
};

/** M3-R1: strict inventory parse; whole non-negative integers, `lote ≥ 1`, unique SKUs. */
export function parseInventoryCsv(text: string): Item[] {
  const seen = new Set<string>();
  return readSheet(text, ITEM_HEADERS).map(({ rowNo, cell }) => {
    const sku = cell("sku");
    const key = sku.toLowerCase();
    if (sku === "" || seen.has(key)) throw invalid();
    seen.add(key);
    return {
      rowNo,
      sku,
      product: cell("product"),
      stock: integer(cell("stock"), 0),
      supplier: cell("supplier"),
      leadDays: integer(cell("leadDays"), 0),
      lot: integer(cell("lot"), 1),
    };
  });
}

type SaleField = Exclude<keyof Sale, "rowNo">;

const SALE_HEADERS: Record<string, SaleField> = {
  fecha: "date",
  date: "date",
  sku: "sku",
  cantidad: "qty",
  qty: "qty",
};

/** M3-R1: strict sales parse; ISO dates and whole quantities. Unknown SKUs are kept here. */
export function parseSalesCsv(text: string): Sale[] {
  return readSheet(text, SALE_HEADERS).map(({ rowNo, cell }) => {
    const date = cell("date");
    const sku = cell("sku");
    if (dayMs(date) === null || sku === "") throw invalid();
    return { rowNo, date, sku, qty: integer(cell("qty"), 0) };
  });
}
