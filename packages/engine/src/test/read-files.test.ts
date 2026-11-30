import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  checkChatText,
  checkSheetText,
  readChatFile,
  readSheetFile,
  textFromZip,
} from "@/lib/read-files";

// Fictional data only (Distribuidora Andina). No real chat export.
const CHAT = [
  "26/11/2026, 08:05 - Celia: Bodega Sur tiene confirmadas sus 40 cajas de aceite.",
  "26/11/2026, 09:30 - Rosa: Perfecto.",
  "27/11/2026, 07:45 - Celia: <Multimedia omitido>",
].join("\n");
const CSV =
  "sku,producto,stock,cliente,pedido\nACE-900,Aceite,12,Bodega Sur,40\nSAL-1K,Sal,150,,\n";

/** Builds a one-entry zip (deflate) the way WhatsApp's export does. */
function zipOf(name: string, text: string, method: 0 | 8 = 8): ArrayBuffer {
  const raw = Buffer.from(text, "utf8");
  const data = method === 8 ? deflateRawSync(raw) : raw;
  const nameBuf = Buffer.from(name, "utf8");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(raw.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(0, 42);
  const cdStart = local.length + nameBuf.length + data.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + nameBuf.length, 12);
  eocd.writeUInt32LE(cdStart, 16);
  const all = Buffer.concat([local, nameBuf, data, central, nameBuf, eocd]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer;
}

describe("textFromZip", () => {
  it("inflates the chat .txt of a WhatsApp zip export", async () => {
    expect(await textFromZip(zipOf("_chat.txt", CHAT))).toBe(CHAT);
  });
  it("reads stored (uncompressed) entries", async () => {
    expect(await textFromZip(zipOf("chat.txt", CHAT, 0))).toBe(CHAT);
  });
  it("rejects a zip with no .txt inside", async () => {
    await expect(textFromZip(zipOf("foto.jpg", "x"))).rejects.toThrow("zip_no_txt");
  });
});

describe("file checks", () => {
  it("summarises a readable chat", () => {
    const r = checkChatText(CHAT);
    expect(r).toMatchObject({ ok: true, summary: "2 mensajes de 2 personas, 26/11 al 27/11" });
  });
  it("lists accepted formats for an unreadable chat (R2)", () => {
    const r = checkChatText("hola, esto no es un chat");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/Formatos aceptados/);
  });
  it("names the missing sheet columns (R4)", () => {
    const r = checkSheetText("a,b\n1,2");
    expect(!r.ok && r.error).toMatch(/Faltan columnas/);
  });
  it("summarises a readable sheet", () => {
    expect(checkSheetText(CSV)).toMatchObject({
      ok: true,
      summary: "2 productos, 1 con pedido de cliente",
    });
  });
  it("summarises a chat read from a zip and refuses other extensions", async () => {
    // jsdom's File has no arrayBuffer(); the browser path is checked in the live preview.
    expect(checkChatText(await textFromZip(zipOf("_chat.txt", CHAT)))).toMatchObject({ ok: true });
    expect((await readChatFile(new File(["x"], "chat.pdf"))).ok).toBe(false);
  });
  it("gives the sheet its own format message", async () => {
    const r = await readSheetFile(new File(["x"], "stock.ods"));
    expect(!r.ok && r.error).toMatch(/planilla de stock como \.csv/);
  });
});
