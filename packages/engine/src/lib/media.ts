import { parseChatExport } from "@/engine";
import { entryBytes, zipEntries } from "@/lib/xlsx";

/**
 * R17: voice notes and photos exported inside the WhatsApp .zip. Only names the chat mentions are
 * read, at most 8 files of at most 4 MB each. They go to Gemini only after Rosa opts in.
 */

export const MEDIA_MAX_FILES = 8;
export const MEDIA_MAX_BYTES = 4_000_000;

export type Via = "audio" | "image";
export type Attachment = { lineNo: number; name: string; via: Via };
export type MediaFile = Attachment & { mime: string; base64: string };
export type TokenUse = { tokensIn: number; tokensOut: number };
export type Transcript = { via: Via; textEs: string; usage?: TokenUse };

const ANDROID = /^(.+\.[a-z0-9]{2,5}) \((archivo adjunto|file attached)\)$/i;
const IOS = /^<(adjunto|attached): (.+\.[a-z0-9]{2,5})>$/i;

const TYPES: Record<string, { mime: string; via: Via }> = {
  opus: { mime: "audio/ogg", via: "audio" },
  ogg: { mime: "audio/ogg", via: "audio" },
  m4a: { mime: "audio/mp4", via: "audio" },
  mp3: { mime: "audio/mpeg", via: "audio" },
  aac: { mime: "audio/aac", via: "audio" },
  jpg: { mime: "image/jpeg", via: "image" },
  jpeg: { mime: "image/jpeg", via: "image" },
  png: { mime: "image/png", via: "image" },
  webp: { mime: "image/webp", via: "image" },
};

const typeOf = (name: string) => TYPES[name.slice(name.lastIndexOf(".") + 1).toLowerCase()];

/** The file name of an attachment line, or null when the text is not one. */
export function attachmentName(text: string): string | null {
  const t = text.trim();
  return ANDROID.exec(t)?.[1]?.trim() ?? IOS.exec(t)?.[2]?.trim() ?? null;
}

/** Audio and photo attachments the chat mentions, with the line they sit on. */
export function listAttachments(chatText: string): Attachment[] {
  const out: Attachment[] = [];
  for (const m of parseChatExport(chatText)) {
    if (m.kind !== "media") continue;
    const name = attachmentName(m.text);
    const type = name ? typeOf(name) : undefined;
    if (name && type) out.push({ lineNo: m.lineNo, name, via: type.via });
  }
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

/** Reads the listed attachments from the zip; missing, unknown or oversized files are skipped. */
export async function mediaFromZip(buf: ArrayBuffer, list: Attachment[]): Promise<MediaFile[]> {
  const entries = zipEntries(buf);
  const byBase = new Map([...entries].map(([n, e]) => [n.slice(n.lastIndexOf("/") + 1), e]));
  const out: MediaFile[] = [];
  for (const a of list) {
    if (out.length >= MEDIA_MAX_FILES) break;
    const entry = byBase.get(a.name);
    const type = typeOf(a.name);
    if (!entry || !type) continue;
    try {
      const bytes = await entryBytes(entry);
      if (bytes.length > MEDIA_MAX_BYTES) continue;
      out.push({ ...a, mime: type.mime, base64: toBase64(bytes) });
    } catch {
      // A file the zip reader cannot open stays as media.
    }
  }
  return out;
}

const PREFIX: Record<Via, string> = { audio: "(audio transcrito)", image: "(foto leída)" };

/**
 * Puts each transcript in place of its attachment, on the same line, so chat line numbers and
 * citations stay exact. Detection then reads it as a normal text message.
 */
export function applyTranscripts(chatText: string, transcripts: Map<number, Transcript>): string {
  const lines = chatText.split(/\r\n|\r|\n/);
  for (const [lineNo, t] of transcripts) {
    const line = lines[lineNo - 1];
    const text = t.textEs.replace(/\s+/g, " ").trim();
    if (line === undefined || !text) continue;
    const cut = line.indexOf(": ");
    if (cut < 0 || !attachmentName(line.slice(cut + 2))) continue;
    lines[lineNo - 1] = `${line.slice(0, cut + 2)}${PREFIX[t.via]} ${text}`;
  }
  return lines.join("\n");
}

export type MediaPort = (file: MediaFile) => Promise<{ textEs: string; usage?: TokenUse }>;

/**
 * Sends each file through the port, two at a time. A failed or empty answer leaves that
 * attachment as media; nothing is guessed.
 */
export async function transcribeAll(
  files: MediaFile[],
  port: MediaPort,
): Promise<Map<number, Transcript>> {
  const out = new Map<number, Transcript>();
  for (let i = 0; i < files.length; i += 2) {
    await Promise.all(
      files.slice(i, i + 2).map(async (f) => {
        try {
          const { textEs, usage } = await port(f);
          if (textEs.trim()) {
            const u = usage ? { tokensIn: usage.tokensIn, tokensOut: usage.tokensOut } : undefined;
            out.set(f.lineNo, { via: f.via, textEs, ...(u ? { usage: u } : {}) });
          }
        } catch {
          // Stays as media.
        }
      }),
    );
  }
  return out;
}

/** R23, R24: what "Cómo lo revisé" shows about the media step. */
export function mediaRunInfo(sent: number, got: Map<number, Transcript>, latencyMs: number) {
  const ts = [...got].sort(([a], [b]) => a - b);
  return {
    sent,
    read: got.size,
    tokensIn: ts.reduce((n, [, t]) => n + (t.usage?.tokensIn ?? 0), 0),
    tokensOut: ts.reduce((n, [, t]) => n + (t.usage?.tokensOut ?? 0), 0),
    latencyMs,
    lines: ts.map(([lineNo, t]) => ({ lineNo, via: t.via, textEs: t.textEs.slice(0, 200) })),
  };
}
