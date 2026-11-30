import { sheetDelimiter, splitRecords } from "@/engine";
import type { Contradiction } from "@/data/ledger";

/** "chat línea 11", or "chat ventas.txt línea 11" when the review read several chats (R28). */
const where = (c: Contradiction) =>
  `chat${c.chat.file ? ` ${c.chat.file}` : ""} línea ${c.chat.line}`;

/**
 * R20 and R21: files Rosa takes away from a review. Both are built in the browser from the
 * shown items; nothing is sent anywhere.
 */

const ORDERED = ["pedido", "cantidad", "ordered", "quantity"];
const NOTE_COLUMN = "revisar_bolete";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

function note(c: Contradiction): string {
  const { chat, sheet } = c.conflict;
  return chat ? `${where(c)} dice ${chat} (antes ${sheet})` : `${where(c)}: ${c.summary}`;
}

function field(v: string, delim: string): string {
  return /["\r\n]/.test(v) || v.includes(delim) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** The same sheet with a `revisar_bolete` note per cited row; a qty_mismatch also fixes `pedido`. */
export function correctedSheetCsv(csvText: string, items: Contradiction[]): string {
  const delim = sheetDelimiter(csvText);
  const eol = csvText.includes("\r\n") ? "\r\n" : "\n";
  const records = splitRecords(csvText, delim);
  const header = records[0] ?? [];
  const orderedCol = header.findIndex((h) => ORDERED.includes(norm(h)));
  const byRow = new Map<number, Contradiction[]>();
  for (const c of items) byRow.set(c.sheet.row, [...(byRow.get(c.sheet.row) ?? []), c]);

  const out = records.map((r, i) => {
    if (i === 0) return [...r, NOTE_COLUMN];
    if (r.length === 0) return r;
    const cited = byRow.get(i + 1) ?? [];
    const row = [...r];
    while (row.length < header.length) row.push("");
    for (const c of cited) {
      if (c.kind === "qty_mismatch" && orderedCol >= 0 && /^\d+([.,]\d+)?$/.test(c.conflict.chat)) {
        row[orderedCol] = c.conflict.chat;
      }
    }
    return [...row, cited.map(note).join(" | ")];
  });
  const text = out.map((r) => r.map((v) => field(v, delim)).join(delim)).join(eol);
  return /\r?\n$/.test(csvText) ? text + eol : text;
}

function icsText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** RFC 5545 line folding: at most 75 octets, continuation lines start with a space. */
function fold(line: string): string[] {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    const limit = out.length === 0 ? 75 : 74;
    if (enc.encode(cur + ch).length > limit) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.map((l, i) => (i === 0 ? l : ` ${l}`));
}

const compact = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");

/** One all-day reminder per item whose sheet date is YYYY-MM-DD. */
export function buildIcs(items: Contradiction[], now: Date = new Date()): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Bolete//Recordatorios//ES"];
  for (const c of items) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(c.sheet.fecha_entrega.trim());
    if (!m) continue;
    const day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    const next = new Date(day.getTime() + 86_400_000);
    const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${c.id}@bolete`,
      `DTSTAMP:${compact(now)}`,
      `DTSTART;VALUE=DATE:${ymd(day)}`,
      `DTEND;VALUE=DATE:${ymd(next)}`,
      `SUMMARY:${icsText(`Entrega ${c.sheet.producto} · ${c.sheet.cliente}`)}`,
      `DESCRIPTION:${icsText(`${c.summary} C${where(c).slice(1)}, planilla fila ${c.sheet.row}.`)}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.flatMap(fold).join("\r\n") + "\r\n";
}
