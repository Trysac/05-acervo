import { describe, expect, it } from "vitest";
import { parseChatExport } from "@/engine";
import {
  applyTranscripts,
  attachmentName,
  listAttachments,
  mediaFromZip,
  transcribeAll,
  mediaRunInfo,
  MEDIA_MAX_BYTES,
  MEDIA_MAX_FILES,
  type Attachment,
} from "@/lib/media";

/** Stored (method 0) zip with the given entries. */
function zip(files: Record<string, Uint8Array>): ArrayBuffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, raw] of Object.entries(files)) {
    const n = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt32LE(raw.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt32LE(raw.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, n, Buffer.from(raw));
    centrals.push(central, n);
    offset += local.length + n.length + raw.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  const all = Buffer.concat([...locals, cd, eocd]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer;
}

// Fictional data only (Distribuidora Andina).
const CHAT = [
  "26/11/2026, 09:10 - Rosa: Buenos días equipo",
  "26/11/2026, 09:12 - Celia: PTT-20261126-WA0003.opus (archivo adjunto)",
  "26/11/2026, 09:13 - Celia: IMG-20261126-WA0004.jpg (archivo adjunto)",
  "26/11/2026, 09:14 - Luis: <adjunto: 00000012-AUDIO-2026-11-26.opus>",
  "26/11/2026, 09:15 - Luis: listo",
].join("\n");

describe("attachments in the chat (R17)", () => {
  it("reads Android and iPhone attachment names", () => {
    expect(attachmentName("PTT-20261126-WA0003.opus (archivo adjunto)")).toBe(
      "PTT-20261126-WA0003.opus",
    );
    expect(attachmentName("IMG-1.jpg (file attached)")).toBe("IMG-1.jpg");
    expect(attachmentName("<adjunto: 00000012-AUDIO-2026-11-26.opus>")).toBe(
      "00000012-AUDIO-2026-11-26.opus",
    );
    expect(attachmentName("<attached: 00000013-PHOTO.jpg>")).toBe("00000013-PHOTO.jpg");
    expect(attachmentName("te aviso mañana")).toBeNull();
  });
  it("tags attachment lines as media so detection skips them", () => {
    const kinds = parseChatExport(CHAT).map((m) => m.kind);
    expect(kinds).toEqual(["text", "media", "media", "media", "text"]);
  });
  it("lists audio and photo attachments with their chat line", () => {
    expect(listAttachments(CHAT)).toEqual([
      { lineNo: 2, name: "PTT-20261126-WA0003.opus", via: "audio" },
      { lineNo: 3, name: "IMG-20261126-WA0004.jpg", via: "image" },
      { lineNo: 4, name: "00000012-AUDIO-2026-11-26.opus", via: "audio" },
    ]);
  });
});

describe("mediaFromZip (R17)", () => {
  it("returns base64 files with a mime type, only for listed attachments", async () => {
    const buf = zip({
      "chat.txt": new TextEncoder().encode(CHAT),
      "PTT-20261126-WA0003.opus": new Uint8Array([1, 2, 3]),
      "IMG-20261126-WA0004.jpg": new Uint8Array([4, 5]),
      "otro.pdf": new Uint8Array([9]),
    });
    const files = await mediaFromZip(buf, listAttachments(CHAT));
    expect(files).toEqual([
      {
        lineNo: 2,
        name: "PTT-20261126-WA0003.opus",
        via: "audio",
        mime: "audio/ogg",
        base64: "AQID",
      },
      {
        lineNo: 3,
        name: "IMG-20261126-WA0004.jpg",
        via: "image",
        mime: "image/jpeg",
        base64: "BAU=",
      },
    ]);
  });
  it("skips files over 4 MB and keeps at most 8", async () => {
    const entries: Record<string, Uint8Array> = { "big.opus": new Uint8Array(MEDIA_MAX_BYTES + 1) };
    const list: Attachment[] = [{ lineNo: 1, name: "big.opus", via: "audio" }];
    for (let i = 0; i < 10; i++) {
      entries[`a${i}.opus`] = new Uint8Array([i]);
      list.push({ lineNo: i + 2, name: `a${i}.opus`, via: "audio" });
    }
    const files = await mediaFromZip(zip(entries), list);
    expect(files).toHaveLength(MEDIA_MAX_FILES);
    expect(files.map((f) => f.name)).not.toContain("big.opus");
  });
});

describe("applyTranscripts (R17)", () => {
  it("replaces the attachment with the transcript on the same line", () => {
    const out = applyTranscripts(
      CHAT,
      new Map([
        [2, { via: "audio" as const, textEs: "Bodega Sur quiere 60\nlatas de leche" }],
        [3, { via: "image" as const, textEs: "Pedido: 40 harina" }],
      ]),
    );
    const lines = out.split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[1]).toBe(
      "26/11/2026, 09:12 - Celia: (audio transcrito) Bodega Sur quiere 60 latas de leche",
    );
    expect(lines[2]).toBe("26/11/2026, 09:13 - Celia: (foto leída) Pedido: 40 harina");
    const msgs = parseChatExport(out);
    expect(msgs[1]).toMatchObject({ lineNo: 2, kind: "text", author: "Celia" });
    expect(msgs[3]!.kind).toBe("media");
  });
});

describe("transcribeAll (R17)", () => {
  it("keeps answers by chat line and leaves failures as media", async () => {
    const files = [2, 3, 4].map((lineNo) => ({
      lineNo,
      name: `f${lineNo}.opus`,
      via: "audio" as const,
      mime: "audio/ogg",
      base64: "AA==",
    }));
    const got = await transcribeAll(files, async (f) => {
      if (f.lineNo === 3) throw new Error("http_500");
      return { textEs: f.lineNo === 4 ? "  " : "quiere 60" };
    });
    expect([...got]).toEqual([[2, { via: "audio", textEs: "quiere 60" }]]);
  });
});

describe("seed demo zip (R17)", () => {
  it("holds one voice note and one photo the chat mentions", async () => {
    const { readFileSync } = await import("node:fs");
    const raw = readFileSync("public/demo/andina-chat-media.zip");
    const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer;
    const { textFromZip } = await import("@/lib/read-files");
    const chat = await textFromZip(buf);
    const files = await mediaFromZip(buf, listAttachments(chat));
    expect(files.map((f) => [f.lineNo, f.via, f.mime])).toEqual([
      [22, "audio", "audio/ogg"],
      [23, "image", "image/jpeg"],
    ]);
  });
});

describe("media run info (R23, R24)", () => {
  it("keeps usage per transcript and sums it with the lines read", async () => {
    const files = [2, 3].map((lineNo) => ({
      lineNo,
      name: `f${lineNo}`,
      via: (lineNo === 2 ? "audio" : "image") as "audio" | "image",
      mime: "audio/ogg",
      base64: "AA==",
    }));
    const got = await transcribeAll(files, async (f) => ({
      textEs: f.lineNo === 2 ? "x".repeat(300) : "Pedido: 40 harina",
      usage: { tokensIn: 100 * f.lineNo, tokensOut: 10 },
    }));
    expect(got.get(2)?.usage).toEqual({ tokensIn: 200, tokensOut: 10 });
    const info = mediaRunInfo(files.length, got, 1_500);
    expect(info).toMatchObject({
      sent: 2,
      read: 2,
      tokensIn: 500,
      tokensOut: 20,
      latencyMs: 1_500,
    });
    expect(info.lines).toEqual([
      { lineNo: 2, via: "audio", textEs: "x".repeat(200) },
      { lineNo: 3, via: "image", textEs: "Pedido: 40 harina" },
    ]);
  });
});
