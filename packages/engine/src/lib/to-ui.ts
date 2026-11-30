import type { Contradiction as EngineItem } from "@/engine";
import type { Confidence, Contradiction, SheetRow } from "@/data/ledger";

const FIELD_BY_KIND: Record<EngineItem["kind"], keyof SheetRow> = {
  stock_short: "stock",
  qty_mismatch: "pedido",
  date_conflict: "fecha_entrega",
  price_mismatch: "precio",
  address_mismatch: "direccion",
  other: "pedido",
};

const CONFIDENCE: Record<EngineItem["confidence"], Confidence> = {
  verificado: "verificado",
  supuesto: "supuesto",
  no_pude_revisar: "no_revisado",
};

const ADDRESS_PHRASE =
  /\b(av\.?|avenida|jr\.?|jir[óo]n|calle|ca\.?|psje\.?|pasaje|mz\.?|urb\.?)\s+[^,.;]+/i;

const DATE_PHRASE =
  /(antes del?\s+|para el\s+|el\s+)?(lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bado|domingo|ma[ñn]ana|hoy|\d{1,2}\/\d{1,2}(\/\d{2,4})?)/i;

/** R28: "Chat · línea 11", or "Chat ventas.txt · línea 11" when the review read several chats. */
export function chatLabel(chat: { line: number; file?: string }): string {
  return chat.file ? `Chat ${chat.file} · línea ${chat.line}` : `Chat · línea ${chat.line}`;
}

/** "2026-11-26T08:05:00" -> "26/11 08:05". Unknown shapes pass through. */
export function shortTimestamp(ts: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(ts);
  return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : ts;
}

function col(columns: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) {
    const v = columns[k];
    if (v !== undefined && v !== "") return v;
  }
  return "";
}

function toNumber(s: string): number {
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

/** The chat value to highlight: a number that differs from the sheet value, or a date phrase. */
export function chatConflictValue(
  quote: string,
  field: keyof SheetRow,
  sheetValue: string,
): string {
  if (field === "fecha_entrega") return DATE_PHRASE.exec(quote)?.[0] ?? "";
  if (field === "direccion") return ADDRESS_PHRASE.exec(quote)?.[0].trim() ?? "";
  const sheetNumber = Number(sheetValue.replace(",", "."));
  for (const m of quote.matchAll(/\d+(?:[.,]\d+)?/g)) {
    const raw = m[0];
    const next = quote.slice((m.index ?? 0) + raw.length);
    if (/^\s*(ml|kg|g|l|lt)\b/i.test(next)) continue; // product size, not a quantity
    // "8.50" in the chat is the same price as 8.5 in the sheet.
    if (raw !== sheetValue && Number(raw.replace(",", ".")) !== sheetNumber) return raw;
  }
  return "";
}

export function toUiItem(c: EngineItem): Contradiction {
  const k = Object.fromEntries(
    Object.entries(c.sheet.columns).map(([key, v]) => [key.trim().toLowerCase(), v]),
  );
  const sheet: Contradiction["sheet"] = {
    row: c.sheet.rowNo,
    sku: col(k, "sku", "codigo", "código"),
    producto: col(k, "producto", "product"),
    stock: toNumber(col(k, "stock", "existencias")),
    cliente: col(k, "cliente", "client"),
    pedido: toNumber(col(k, "pedido", "cantidad", "ordered", "quantity")),
    fecha_entrega: col(k, "fecha_entrega", "fecha de entrega", "delivery_date"),
  };
  const precio = col(k, "precio", "precio_unitario", "price");
  if (precio && Number.isFinite(Number(precio.replace(",", ".")))) sheet.precio = toNumber(precio);
  const telefono = col(k, "telefono", "teléfono", "celular", "phone");
  if (telefono) sheet.telefono = telefono;
  const direccion = col(k, "direccion", "dirección", "address");
  if (direccion) sheet.direccion = direccion;
  const sheetField = FIELD_BY_KIND[c.kind];
  const sheetValue = String(sheet[sheetField] ?? "");
  return {
    id: c.id,
    kind: c.kind === "other" ? "qty_mismatch" : c.kind,
    tier: c.tier,
    confidence: CONFIDENCE[c.confidence],
    summary: c.summaryEs,
    chat: {
      line: c.chat.lineNo,
      author: c.chat.author,
      timestamp: shortTimestamp(c.chat.ts),
      quote: c.chat.quote,
    },
    sheet,
    conflict: {
      chat: chatConflictValue(c.chat.quote, sheetField, sheetValue),
      sheet: sheetValue,
      sheetField,
    },
    missing: c.missing,
    draft: c.draftEs ?? "",
  };
}
