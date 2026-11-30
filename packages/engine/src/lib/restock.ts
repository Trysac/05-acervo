import type { Oversold } from "@/engine";
import type { Contradiction } from "@/data/ledger";

/** R35: a gris draft; it changes nothing in the sheet and sends nothing. */
export type Restock = { text: string; row: number; tier: "gris" };

export function restockForItem(item: Contradiction): Restock | null {
  if (item.kind !== "stock_short") return null;
  const n = item.sheet.pedido - item.sheet.stock;
  if (!(n > 0)) return null;
  return {
    text: `Reponer ${n} de ${item.sheet.producto || item.sheet.sku}`,
    row: item.sheet.row,
    tier: "gris",
  };
}

export function restockForOversold(o: Oversold): Restock | null {
  if (!(o.shortfall > 0) || o.rows.length === 0) return null;
  return {
    text: `Reponer ${o.shortfall} de ${o.product || o.sku}`,
    row: o.rows[0]!.rowNo,
    tier: "gris",
  };
}
