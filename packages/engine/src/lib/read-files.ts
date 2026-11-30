import { parseChatExport, parseSheetCsv } from "@/engine";
import { listAttachments, mediaFromZip, type MediaFile } from "@/lib/media";
import { csvFromXlsx, entryText, listWorksheets, zipEntries } from "@/lib/xlsx";

/** What the upload step shows once a file is read in the browser. */
export type FileCheck =
  | {
      ok: true;
      text: string;
      summary: string;
      media?: MediaFile[];
      /** R36: the worksheet read and every worksheet of an .xlsx with more than one. */
      sheet?: string;
      sheets?: { name: string; usable: boolean }[];
    }
  | { ok: false; error: string };

/** "1 producto", "3 productos". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const SHEET_MAX_BYTES = 5_000_000;
const CHAT_MAX_BYTES = 20_000_000;

const dayMonth = (iso: string) => {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[2]}/${m[1]}` : iso;
};

/**
 * Minimal reader for the .zip WhatsApp builds for "Exportar chat". It finds the first .txt entry
 * and inflates it with the browser's DecompressionStream. No dependency, no upload.
 */
export async function textFromZip(buf: ArrayBuffer): Promise<string> {
  for (const [name, entry] of zipEntries(buf)) {
    if (!name.toLowerCase().endsWith(".txt") || name.includes("__MACOSX")) continue;
    return await entryText(entry);
  }
  throw new Error("zip_no_txt");
}

export function checkChatText(text: string): FileCheck {
  try {
    const msgs = parseChatExport(text);
    const said = msgs.filter((m) => m.kind === "text");
    if (said.length === 0) return { ok: false, error: "El chat no tiene mensajes de texto." };
    const authors = new Set(said.map((m) => m.author)).size;
    const first = dayMonth(msgs[0]!.ts);
    const last = dayMonth(msgs[msgs.length - 1]!.ts);
    const range = first === last ? first : `${first} al ${last}`;
    return {
      ok: true,
      text,
      summary: `${plural(said.length, "mensaje", "mensajes")} de ${plural(authors, "persona", "personas")}, ${range}`,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No pude leer el chat." };
  }
}

export function checkSheetText(text: string): FileCheck {
  try {
    const rows = parseSheetCsv(text);
    if (rows.length === 0) return { ok: false, error: "La planilla no tiene filas de datos." };
    const withOrders = rows.filter((r) => r.client || r.ordered !== undefined).length;
    return {
      ok: true,
      text,
      summary: `${plural(rows.length, "producto", "productos")}, ${withOrders} con pedido de cliente`,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No pude leer la planilla." };
  }
}

export async function readChatFile(file: File): Promise<FileCheck> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".txt") && !lower.endsWith(".zip")) {
    return {
      ok: false,
      error:
        "No reconozco este formato. Acepto el chat exportado de WhatsApp (Android o iPhone, en español) como .txt o .zip.",
    };
  }
  if (file.size > CHAT_MAX_BYTES) return { ok: false, error: "El archivo pesa más de 20 MB." };
  if (lower.endsWith(".txt")) return checkChatText(await file.text());
  try {
    const buf = await file.arrayBuffer();
    const check = checkChatText(await textFromZip(buf));
    if (!check.ok) return check;
    // R17: voice notes and photos exported with the chat. Read now, sent only on opt-in.
    const media = await mediaFromZip(buf, listAttachments(check.text)).catch(() => []);
    return media.length > 0 ? { ...check, media } : check;
  } catch {
    return {
      ok: false,
      error:
        "No encontré el chat dentro del .zip. Exporta el chat sin archivos y vuelve a subirlo.",
    };
  }
}

export async function readSheetFile(file: File, sheet?: string): Promise<FileCheck> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".csv") && !lower.endsWith(".xlsx")) {
    return {
      ok: false,
      error:
        "No reconozco este formato. Acepto la planilla de stock como .csv (separada por comas o punto y coma) o .xlsx de Excel.",
    };
  }
  if (file.size > SHEET_MAX_BYTES) return { ok: false, error: "El archivo pesa más de 5 MB." };
  if (lower.endsWith(".csv")) return checkSheetText(await file.text());
  try {
    return await checkXlsx(await file.arrayBuffer(), sheet);
  } catch {
    return {
      ok: false,
      error: "No pude leer este .xlsx. Guárdalo de nuevo en Excel o expórtalo como .csv.",
    };
  }
}

/**
 * R36: reads one worksheet of an .xlsx. Without `chosen` it preselects the first worksheet that
 * has the required columns (else the first). With more than one worksheet, `sheets` lists them so
 * the user can pick another; picking one calls this again with its name.
 */
export async function checkXlsx(buf: ArrayBuffer, chosen?: string): Promise<FileCheck> {
  const list = await listWorksheets(buf);
  if (list.length === 0) throw new Error("xlsx_no_sheet");
  const csvs = await Promise.all(list.map((s) => csvFromXlsx(buf, s.name)));
  const usable = csvs.map((csv) => {
    try {
      return parseSheetCsv(csv).length > 0;
    } catch {
      return false;
    }
  });
  const index =
    chosen !== undefined && list.some((s) => s.name === chosen)
      ? list.findIndex((s) => s.name === chosen)
      : Math.max(0, usable.indexOf(true));
  const check = checkSheetText(csvs[index] ?? "");
  const name = list[index]!.name;
  if (!check.ok) {
    return {
      ...check,
      error:
        list.length > 1
          ? `La hoja ${name} no tiene las columnas de stock. ${check.error}`
          : check.error,
    };
  }
  if (list.length === 1) return check;
  return {
    ...check,
    sheet: name,
    sheets: list.map((s, i) => ({ name: s.name, usable: usable[i]! })),
  };
}
