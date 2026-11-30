/**
 * Minimal .zip and .xlsx readers for the browser. No dependency, no upload: the file is read with
 * DataView and inflated with DecompressionStream. The .xlsx reader turns the first worksheet into
 * CSV text so it goes through the same parseSheetCsv contract (SPEC T9).
 */

type Entry = { method: number; data: Uint8Array<ArrayBuffer> };

/** Reads the central directory and returns every entry by name. Throws "zip_invalid". */
export function zipEntries(buf: ArrayBuffer): Map<string, Entry> {
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  // End of central directory: signature 0x06054b50, searched from the end.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("zip_invalid");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder("utf-8");
  const out = new Map<string, Entry>();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error("zip_invalid");
    const method = view.getUint16(p + 10, true);
    const compressed = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    out.set(name, { method, data: bytes.subarray(start, start + compressed) });
  }
  return out;
}

/** Inflates one entry to bytes. Throws "zip_method" for anything but stored or deflate. */
export async function entryBytes(e: Entry): Promise<Uint8Array> {
  if (e.method === 0) return e.data;
  if (e.method !== 8) throw new Error("zip_method");
  const data = e.data;
  const source = new ReadableStream<BufferSource>({
    start(c) {
      c.enqueue(data);
      c.close();
    },
  });
  const out = new Response(source.pipeThrough(new DecompressionStream("deflate-raw")));
  return new Uint8Array(await out.arrayBuffer());
}

/** Inflates one entry to UTF-8 text. */
export async function entryText(e: Entry): Promise<string> {
  return new TextDecoder("utf-8").decode(await entryBytes(e));
}

const unescapeXml = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

/** Concatenates every <t> inside a fragment (plain or rich text runs). */
const allText = (xml: string) =>
  [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1] ?? "")).join("");

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/** "B" → 1, "AA" → 26. */
const colIndex = (ref: string) => {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

const csvField = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Excel date serial (1900 system) → YYYY-MM-DD. */
const serialToIso = (n: number) =>
  new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000).toISOString().slice(0, 10);

export type Worksheet = { name: string; path: string };

/** Worksheets in workbook order, with the file each one lives in. */
async function worksheetsOf(entries: Map<string, Entry>): Promise<Worksheet[]> {
  const out: Worksheet[] = [];
  const wb = entries.get("xl/workbook.xml");
  const rels = entries.get("xl/_rels/workbook.xml.rels");
  if (wb && rels) {
    const relTags = [...(await entryText(rels)).matchAll(/<Relationship\b[^>]*>/g)].map(
      (m) => m[0],
    );
    for (const m of (await entryText(wb)).matchAll(/<sheet\b[^>]*>/g)) {
      const rid = attr(m[0], "r:id");
      const rel = relTags.find((t) => attr(t, "Id") === rid);
      const target = rel ? (attr(rel, "Target") ?? "") : "";
      const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
      if (rel && entries.has(path)) {
        out.push({ name: unescapeXml(attr(m[0], "name") ?? `Hoja ${out.length + 1}`), path });
      }
    }
  }
  if (out.length > 0) return out;
  // No usable workbook part: fall back to the worksheet files themselves.
  return [...entries.keys()]
    .filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k))
    .sort()
    .map((path, i) => ({ name: `Hoja ${i + 1}`, path }));
}

/** R36: the worksheets of an .xlsx, in order. Empty when the file has none. */
export async function listWorksheets(buf: ArrayBuffer): Promise<Worksheet[]> {
  return worksheetsOf(zipEntries(buf));
}

/**
 * One worksheet of an .xlsx as CSV text: the one named `sheetName`, else the first. Empty
 * spreadsheet rows stay as empty lines so parseSheetCsv keeps the real row number. Date serials in
 * a "fecha" column become ISO dates. Throws "xlsx_no_sheet" when there is no such worksheet.
 */
export async function csvFromXlsx(buf: ArrayBuffer, sheetName?: string): Promise<string> {
  const entries = zipEntries(buf);
  const sheets = await worksheetsOf(entries);
  const chosen = sheetName === undefined ? sheets[0] : sheets.find((s) => s.name === sheetName);
  const path = chosen?.path;
  const sheetEntry = path ? entries.get(path) : undefined;
  if (!sheetEntry) throw new Error("xlsx_no_sheet");
  const shared: string[] = [];
  const sst = entries.get("xl/sharedStrings.xml");
  if (sst) {
    for (const m of (await entryText(sst)).matchAll(/<si>([\s\S]*?)<\/si>/g))
      shared.push(allText(m[1] ?? ""));
  }
  const xml = await entryText(sheetEntry);
  const grid = new Map<number, string[]>();
  let maxRow = 0;
  let nextRow = 1;
  for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number(attr(rm[1] ?? "", "r") ?? nextRow);
    nextRow = r + 1;
    const cells: string[] = [];
    let nextCol = 0;
    for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = cm[1] ?? "";
      const ref = attr(tag, "r");
      const col = ref ? colIndex(ref) : nextCol;
      nextCol = col + 1;
      const body = cm[2] ?? "";
      const t = attr(tag, "t");
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value = "";
      if (t === "s") value = shared[Number(v)] ?? "";
      else if (t === "inlineStr") value = allText(body);
      else if (t === "b") value = v === "1" ? "TRUE" : "FALSE";
      else value = unescapeXml(v ?? "");
      cells[col] = value;
    }
    if (cells.some((c) => c !== undefined && c !== "")) {
      grid.set(r, cells);
      maxRow = Math.max(maxRow, r);
    }
  }
  const header = grid.get(1) ?? [];
  const dateCols = new Set(header.flatMap((h, i) => (h && /fecha|date/i.test(h) ? [i] : [])));
  const width = Math.max(0, ...[...grid.values()].map((c) => c.length));
  const lines: string[] = [];
  for (let r = 1; r <= maxRow; r++) {
    const cells = grid.get(r);
    if (!cells) {
      lines.push("");
      continue;
    }
    const row: string[] = [];
    for (let i = 0; i < width; i++) {
      let v = cells[i] ?? "";
      if (r > 1 && dateCols.has(i) && /^\d+(\.\d+)?$/.test(v)) {
        const n = Number(v);
        if (n > 20_000 && n < 80_000) v = serialToIso(n);
      }
      row.push(csvField(v));
    }
    lines.push(row.join(","));
  }
  return lines.join("\n") + "\n";
}
