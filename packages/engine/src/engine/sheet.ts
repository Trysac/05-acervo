import type { SheetRow } from "./types";

export class SheetFormatError extends Error {
  constructor(public missing: string[]) {
    super(
      `Faltan columnas en la planilla: ${missing.join(", ")}. Se aceptan sku/código, producto/product y stock/existencias.`,
    );
    this.name = "SheetFormatError";
  }
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_\s]/g, "")
    .trim()
    .replace(/\s+/g, "_");

const ALIASES: Record<string, string[]> = {
  sku: ["sku", "codigo"],
  product: ["producto", "product"],
  stock: ["stock", "existencias"],
  client: ["cliente", "client"],
  ordered: ["pedido", "cantidad", "ordered", "quantity"],
  promisedDate: ["fecha_entrega", "fecha_de_entrega", "delivery_date"],
};

/** R45: common header names, matched by prefix after the exact pass, one column per field. */
const PATTERNS: [string, RegExp][] = [
  ["stock", /^(stock|saldo|existencia|disponible|inventario)(?!.*(min|max|segur|ideal))/],
  ["sku", /^(cod|sku|item$)(?!.*(client|prov))/],
  ["product", /^(producto|descripcion|articulo|product|nombre)/],
  ["client", /^(cliente|razon_social|customer)/],
  ["ordered", /^(cant|unidades_ped|qty|quantity)(?!.*(min|max|entreg|despach))/],
  ["promisedDate", /^((f|fecha)_(de_)?entrega|entrega$|delivery)/],
];

/** Splits CSV text into records; a blank line is an empty record. */
export function splitRecords(text: string, delim: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  let any = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i] as string;
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else if (c === '"') {
      q = true;
      any = true;
    } else if (c === delim) {
      row.push(cur);
      cur = "";
      any = true;
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cur);
      out.push(any || cur !== "" || row.length > 1 ? row : []);
      row = [];
      cur = "";
      any = false;
    } else {
      cur += c;
      any = true;
    }
  }
  if (cur !== "" || row.length > 0) {
    row.push(cur);
    out.push(row);
  }
  return out;
}

/**
 * R45: "1.200" and "1,200" are thousands, "1,5" and "1.5" decimals, "2.500,50" both;
 * a trailing unit ("40 cajas") is dropped.
 */
function num(s: string): number | undefined {
  const m = /^-?[\d.,]+/.exec(s.replace(/\s/g, ""));
  if (!m) return undefined;
  let v = m[0];
  if (v.includes(".") && v.includes(",")) {
    const dec = v.lastIndexOf(",") > v.lastIndexOf(".") ? "," : ".";
    v = v
      .split(dec === "," ? "." : ",")
      .join("")
      .replace(",", ".");
  } else if (/^-?\d{1,3}([.,]\d{3})+$/.test(v)) v = v.replace(/[.,]/g, "");
  else v = v.replace(",", ".");
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/** `;` when the header line has more semicolons than commas, else `,`. */
export function sheetDelimiter(text: string): ";" | "," {
  const firstLine = text.replace(/^﻿/, "").split(/\r?\n/)[0] ?? "";
  return (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
}

export function parseSheetCsv(text: string): SheetRow[] {
  const delim = sheetDelimiter(text);
  const records = splitRecords(text, delim);
  const header = records[0] ?? [];
  const idx: Record<string, number> = {};
  const names = header.map(norm);
  names.forEach((n, i) => {
    for (const [key, list] of Object.entries(ALIASES)) {
      if (idx[key] === undefined && list.includes(n)) idx[key] = i;
    }
  });
  const taken = new Set(Object.values(idx));
  for (const [key, re] of PATTERNS) {
    if (idx[key] !== undefined) continue;
    const i = names.findIndex((n, j) => !taken.has(j) && re.test(n));
    if (i >= 0) {
      idx[key] = i;
      taken.add(i);
    }
  }
  const missing: string[] = [];
  if (idx["sku"] === undefined && idx["product"] === undefined) missing.push("sku o producto");
  if (idx["stock"] === undefined) missing.push("stock");
  if (missing.length) throw new SheetFormatError(missing);

  const get = (r: string[], k: string) =>
    idx[k] === undefined ? "" : (r[idx[k] as number] ?? "").trim();
  const rows: SheetRow[] = [];
  records.forEach((r, i) => {
    if (i === 0 || r.every((c) => c.trim() === "")) return;
    const stock = num(get(r, "stock"));
    if (stock === undefined) return;
    const raw: Record<string, string> = {};
    header.forEach((h, j) => (raw[h.trim()] = (r[j] ?? "").trim()));
    const row: SheetRow = {
      rowNo: i + 1,
      sku: get(r, "sku"),
      product: get(r, "product"),
      stock,
      raw,
    };
    const client = get(r, "client");
    if (client) row.client = client;
    const ordered = num(get(r, "ordered"));
    if (ordered !== undefined) row.ordered = ordered;
    const d = get(r, "promisedDate");
    if (d) row.promisedDate = d;
    rows.push(row);
  });
  return rows;
}
