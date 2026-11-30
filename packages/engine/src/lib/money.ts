import type { Contradiction } from "@/data/ledger";

/**
 * Money at risk for one item (R15), from the sheet row's price. Null when the row has no price,
 * so the UI shows nothing instead of a guess.
 */
export function moneyAtRisk(item: Contradiction): number | null {
  const price = item.sheet.precio;
  if (price === undefined || !Number.isFinite(price) || price <= 0) return null;
  const { stock, pedido } = item.sheet;
  switch (item.kind) {
    case "stock_short":
      return Math.max(0, pedido - stock) * price;
    case "qty_mismatch": {
      const chat = Number(item.conflict.chat.replace(",", "."));
      return Number.isFinite(chat) ? Math.abs(chat - pedido) * price : null;
    }
    case "date_conflict":
      return pedido * price;
    case "price_mismatch": {
      // R27: |chat price - sheet price| x ordered.
      const chat = Number(item.conflict.chat.replace(",", "."));
      return Number.isFinite(chat) && item.conflict.chat !== ""
        ? Math.abs(chat - price) * pedido
        : null;
    }
    case "address_mismatch":
      return null;
  }
}

/** Sum over the items that have a price; null when none has. */
export function totalAtRisk(items: Contradiction[]): number | null {
  const values = items.map(moneyAtRisk).filter((v): v is number => v !== null);
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
}

export const formatSoles = (n: number) =>
  new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(n);
