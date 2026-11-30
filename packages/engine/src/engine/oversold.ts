import type { SheetRow } from "./types";

/** A SKU whose summed orders across rows exceed its stock (R29). Deterministic, no LLM. */
export interface Oversold {
  sku: string;
  product: string;
  demand: number;
  stock: number;
  shortfall: number;
  /** shortfall x price, or null when the sheet has no price for the SKU. */
  atRisk: number | null;
  rows: { rowNo: number; client?: string; ordered: number }[];
}

const priceOf = (r: SheetRow): number | null => {
  const raw = r.raw["precio"] ?? r.raw["price"] ?? r.raw["precio_unitario"] ?? "";
  const n = Number(raw.replace(",", "."));
  return raw !== "" && Number.isFinite(n) && n > 0 ? n : null;
};

export function findOversold(rows: SheetRow[]): Oversold[] {
  const bySku = new Map<string, SheetRow[]>();
  for (const r of rows) {
    if (!r.sku || !r.ordered) continue;
    bySku.set(r.sku, [...(bySku.get(r.sku) ?? []), r]);
  }
  const out: Oversold[] = [];
  for (const [sku, group] of bySku) {
    const demand = group.reduce((a, r) => a + (r.ordered ?? 0), 0);
    const stock = group[0]!.stock;
    if (group.length < 2 || demand <= stock) continue;
    const shortfall = demand - stock;
    const price = group.map(priceOf).find((p) => p !== null) ?? null;
    out.push({
      sku,
      product: group[0]!.product,
      demand,
      stock,
      shortfall,
      atRisk: price === null ? null : shortfall * price,
      rows: group.map((r) => ({
        rowNo: r.rowNo,
        ...(r.client ? { client: r.client } : {}),
        ordered: r.ordered ?? 0,
      })),
    });
  }
  return out.sort((a, b) => (b.atRisk ?? -1) - (a.atRisk ?? -1));
}
