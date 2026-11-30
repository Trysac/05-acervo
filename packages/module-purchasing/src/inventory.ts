export interface Item {
  rowNo: number;
  sku: string;
  product: string;
  stock: number;
  supplier: string;
  leadDays: number;
  lot: number;
}

export interface Sale {
  rowNo: number;
  date: string;
  sku: string;
  qty: number;
}

export function parseInventoryCsv(_text: string): Item[] {
  throw new Error("not implemented");
}

export function parseSalesCsv(_text: string): Sale[] {
  throw new Error("not implemented");
}
