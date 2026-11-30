import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseSheetCsv } from "@/engine";
import { checkSheetText, checkXlsx } from "@/lib/read-files";
import { csvFromXlsx, listWorksheets, zipEntries } from "@/lib/xlsx";

/** Builds a multi-entry zip: the first entry stored, the rest deflated. */
function zip(files: Record<string, string>): ArrayBuffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  Object.entries(files).forEach(([name, text], i) => {
    const method = i === 0 ? 0 : 8;
    const raw = Buffer.from(text, "utf8");
    const data = method === 8 ? deflateRawSync(raw) : raw;
    const n = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, n, data);
    centrals.push(central, n);
    offset += local.length + n.length + data.length;
  });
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
const WORKBOOK = `<workbook xmlns:r="x"><sheets><sheet name="Stock" sheetId="1" r:id="rId1"/></sheets></workbook>`;
const RELS = `<Relationships><Relationship Id="rId1" Type="ws" Target="worksheets/sheet1.xml"/></Relationships>`;
const SST = `<sst><si><t>sku</t></si><si><t>producto</t></si><si><t>stock</t></si><si><t>cliente</t></si><si><t>pedido</t></si><si><t>fecha_entrega</t></si><si><t>ACE-900</t></si><si><r><t>Aceite vegetal</t></r><r><t xml:space="preserve"> 900ml</t></r></si><si><t>Bodega Sur</t></si><si><t>Sal &amp; especias</t></si></sst>`;
const SHEET = `<worksheet><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c></row>
<row r="2"><c r="A2" t="s"><v>6</v></c><c r="B2" t="s"><v>7</v></c><c r="C2"><v>12</v></c><c r="D2" t="s"><v>8</v></c><c r="E2"><v>40</v></c><c r="F2"><v>46353</v></c></row>
<row r="4"><c r="A4" t="inlineStr"><is><t>SAL-1K</t></is></c><c r="B4" t="s"><v>9</v></c><c r="C4"><v>150</v></c></row>
</sheetData></worksheet>`;
const XLSX = () =>
  zip({
    "[Content_Types].xml": "<Types/>",
    "xl/workbook.xml": WORKBOOK,
    "xl/_rels/workbook.xml.rels": RELS,
    "xl/sharedStrings.xml": SST,
    "xl/worksheets/sheet1.xml": SHEET,
  });

describe("csvFromXlsx (T9)", () => {
  it("lists every zip entry", () => {
    expect([...zipEntries(XLSX()).keys()]).toContain("xl/worksheets/sheet1.xml");
  });
  it("turns the first worksheet into CSV, keeping row numbers and dates", async () => {
    const csv = await csvFromXlsx(XLSX());
    expect(csv).toBe(
      [
        "sku,producto,stock,cliente,pedido,fecha_entrega",
        "ACE-900,Aceite vegetal 900ml,12,Bodega Sur,40,2026-11-27",
        "",
        "SAL-1K,Sal & especias,150,,,",
        "",
      ].join("\n"),
    );
    const rows = parseSheetCsv(csv);
    expect(rows.map((r) => r.rowNo)).toEqual([2, 4]);
    expect(rows[0]).toMatchObject({ sku: "ACE-900", stock: 12, ordered: 40, client: "Bodega Sur" });
  });
  it("feeds the same sheet check as a CSV", async () => {
    expect(checkSheetText(await csvFromXlsx(XLSX()))).toMatchObject({
      ok: true,
      summary: "2 productos, 1 con pedido de cliente",
    });
  });
  it("falls back to the first worksheet file without a workbook", async () => {
    const csv = await csvFromXlsx(
      zip({ "a.xml": "<x/>", "xl/worksheets/sheet1.xml": SHEET, "xl/sharedStrings.xml": SST }),
    );
    expect(csv.split("\n")[0]).toBe("sku,producto,stock,cliente,pedido,fecha_entrega");
  });
  it("quotes fields with commas and rejects a workbook with no sheet", async () => {
    const sheet = `<worksheet><sheetData><row r="1"><c t="inlineStr"><is><t>a,b</t></is></c></row></sheetData></worksheet>`;
    expect(await csvFromXlsx(zip({ x: "", "xl/worksheets/sheet1.xml": sheet }))).toBe('"a,b"\n');
    await expect(csvFromXlsx(zip({ x: "", "y.xml": "<x/>" }))).rejects.toThrow("xlsx_no_sheet");
  });
});

const NOTES = `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>nota</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>hola</t></is></c></row></sheetData></worksheet>`;
const TWO_SHEETS = () =>
  zip({
    "[Content_Types].xml": "<Types/>",
    "xl/workbook.xml": `<workbook xmlns:r="x"><sheets><sheet name="Notas" sheetId="1" r:id="rId1"/><sheet name="Stock" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Type="ws" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="ws" Target="worksheets/sheet2.xml"/></Relationships>`,
    "xl/sharedStrings.xml": SST,
    "xl/worksheets/sheet1.xml": NOTES,
    "xl/worksheets/sheet2.xml": SHEET,
  });

describe("worksheet pick (T33, R36)", () => {
  it("lists the worksheets by name, in workbook order", async () => {
    expect((await listWorksheets(TWO_SHEETS())).map((s) => s.name)).toEqual(["Notas", "Stock"]);
  });
  it("reads the named worksheet", async () => {
    expect((await csvFromXlsx(TWO_SHEETS(), "Notas")).split("\n")[0]).toBe("nota");
    expect((await csvFromXlsx(TWO_SHEETS(), "Stock")).split("\n")[0]).toContain("sku");
  });
  it("preselects the first worksheet with the required columns", async () => {
    const r = await checkXlsx(TWO_SHEETS());
    expect(r).toMatchObject({ ok: true, sheet: "Stock" });
    if (r.ok) {
      expect(r.sheets).toEqual([
        { name: "Notas", usable: false },
        { name: "Stock", usable: true },
      ]);
      expect(r.summary).toBe("2 productos, 1 con pedido de cliente");
    }
  });
  it("reparses when another worksheet is chosen, and fails on an unusable one", async () => {
    expect((await checkXlsx(TWO_SHEETS(), "Notas")).ok).toBe(false);
    expect(await checkXlsx(TWO_SHEETS(), "Stock")).toMatchObject({ ok: true, sheet: "Stock" });
  });
  it("offers no choice for a single worksheet", async () => {
    const r = await checkXlsx(XLSX());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.sheets).toBeUndefined();
  });
});
