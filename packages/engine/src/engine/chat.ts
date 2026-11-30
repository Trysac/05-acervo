import type { ChatMessage, MessageKind } from "./types";

export class ChatFormatError extends Error {
  constructor() {
    super(
      "No reconocí el formato del chat. Formatos aceptados: exportación de WhatsApp en español para Android " +
        "(26/11/2026, 09:10 - Autor: texto) o iPhone ([26/11/2026, 09:10:05] Autor: texto), como archivo .txt.",
    );
    this.name = "ChatFormatError";
  }
}

const ANDROID =
  /^(\d{1,4})([/.-])(\d{1,2})\2(\d{1,4}),?\s(\d{1,2}):(\d{2})(?::(\d{2}))?\s?([AaPp]\.?\s?[Mm]\.?)?\s-\s(.*)$/;
const IOS =
  /^\[(\d{1,4})([/.-])(\d{1,2})\2(\d{1,4}),?\s(\d{1,2}):(\d{2})(?::(\d{2}))?\s?([AaPp]\.?\s?[Mm]\.?)?\]\s(.*)$/;

const MEDIA = [
  /^<?(multimedia|imagen|audio|video|sticker|gif|documento|contacto|ubicación)\s(omitid[oa])>?$/i,
  /^<attached:.*>$/i,
  /^<media omitted>$/i,
  /^(imagen|audio|video|sticker|gif|documento)\somitid[oa]$/i,
  /^.+\.[a-z0-9]{2,5} \((archivo adjunto|file attached)\)$/i,
  /^<adjunto: .+>$/i,
];
const DELETED = [
  /^(🚫\s*)?eliminaste este mensaje\.?$/i,
  /^(🚫\s*)?se eliminó este mensaje\.?$/i,
  /^(🚫\s*)?este mensaje fue eliminado\.?$/i,
];
const ENCRYPTION = /^los mensajes y las llamadas están cifrados/i;
const EDITED = /\s*<se editó este mensaje\.?>\s*$/i;

interface Header {
  a: number;
  b: number;
  c: number;
  hh: number;
  mm: number;
  ss: number;
  ampm: string | undefined;
  rest: string;
}

function matchHeader(line: string): Header | null {
  const m = IOS.exec(line) ?? ANDROID.exec(line);
  if (!m) return null;
  return {
    a: Number(m[1]),
    b: Number(m[3]),
    c: Number(m[4]),
    hh: Number(m[5]),
    mm: Number(m[6]),
    ss: Number(m[7] ?? 0),
    ampm: m[8],
    rest: m[9] ?? "",
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

function toIso(h: Header, monthFirst: boolean): string {
  let year: number, month: number, day: number;
  if (h.a > 31) {
    // ISO yyyy-mm-dd
    year = h.a;
    month = h.b;
    day = h.c;
  } else {
    year = h.c < 100 ? 2000 + h.c : h.c;
    if (monthFirst) {
      month = h.a;
      day = h.b;
    } else {
      day = h.a;
      month = h.b;
    }
  }
  let hour = h.hh;
  if (h.ampm) {
    const pm = h.ampm.toLowerCase().startsWith("p");
    hour = (hour % 12) + (pm ? 12 : 0);
  }
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(h.mm)}:${pad(h.ss)}`;
}

function classify(text: string): MessageKind {
  const t = (text.split("\n")[0] ?? "").trim();
  if (MEDIA.some((r) => r.test(t))) return "media";
  if (DELETED.some((r) => r.test(t))) return "deleted";
  return "text";
}

export function parseChatExport(input: string): ChatMessage[] {
  const clean = input.replace(/^﻿/, "").replace(/[‎‏]/g, "").replace(/[  ]/g, " ");
  const lines = clean.split(/\r\n|\r|\n/);

  interface Raw {
    lineNo: number;
    h: Header;
    body: string[];
  }
  const raws: Raw[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    const h = matchHeader(line);
    if (h) raws.push({ lineNo: i + 1, h, body: [h.rest] });
    else if (raws.length > 0) raws[raws.length - 1]!.body.push(line);
  }
  if (raws.length === 0) throw new ChatFormatError();

  const monthFirst =
    raws.some((r) => r.h.a <= 31 && r.h.a < 32 && r.h.b > 12) &&
    !raws.some((r) => r.h.a <= 31 && r.h.a > 12);

  const out: ChatMessage[] = [];
  for (const r of raws) {
    while (r.body.length > 1 && r.body[r.body.length - 1]!.trim() === "") r.body.pop();
    const full = r.body.join("\n");
    if (ENCRYPTION.test(full)) continue;
    const am = /^([^:\n]+?): ([\s\S]*)$/.exec(full);
    let author = "";
    let text = full;
    let isSystem = true;
    // R45: 'Rosa creó el grupo "Pedidos: Sur"' is a system line, not an author.
    if (am && !/["“”]/.test(am[1]!)) {
      author = am[1]!.trim();
      text = am[2]!;
      isSystem = false;
    }
    text = text.replace(EDITED, "");
    const kind: MessageKind = isSystem ? "system" : classify(text);
    out.push({
      id: `m${r.lineNo}`,
      lineNo: r.lineNo,
      ts: toIso(r.h, monthFirst),
      author,
      text,
      kind,
    });
  }
  return out;
}
