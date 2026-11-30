import type { Item, Sale } from "./inventory";
import type { LeadTimeQuote } from "./leadtimes";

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

export function dailyDemand(_sales: Sale[], _today: string): Map<string, Demand> {
  throw new Error("not implemented");
}

export function suggestReplenishment(
  _items: Item[],
  _sales: Sale[],
  _quotes: LeadTimeQuote[],
  _today: string,
): Suggestion[] {
  throw new Error("not implemented");
}
