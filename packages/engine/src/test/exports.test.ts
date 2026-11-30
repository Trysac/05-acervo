import { describe, expect, it } from "vitest";
import { ledger } from "@/data/ledger";
import { buildIcs, correctedSheetCsv } from "@/lib/exports";
import { parseSheetCsv, splitRecords } from "@/engine";
import seedStock from "@/data/seed/andina-stock.csv?raw";

// Fictional data only (Distribuidora Andina).
describe("correctedSheetCsv (R20)", () => {
  it("keeps every row and adds a revisar_bolete note on cited rows", () => {
    const out = correctedSheetCsv(seedStock, ledger);
    const before = splitRecords(seedStock, ",").filter((r) => r.length);
    const after = splitRecords(out, ",").filter((r) => r.length);
    expect(after).toHaveLength(before.length);
    expect(after[0]).toEqual([...before[0]!, "revisar_bolete"]);
    // Row 2 (ACE-900, stock_short): note only, stock untouched.
    expect(after[1]!.slice(0, -1)).toEqual(before[1]);
    expect(after[1]!.at(-1)).toBe("chat línea 11 dice 40 (antes 12)");
    // Unrelated row: empty note.
    expect(after[5]!.at(-1)).toBe("");
  });

  it("sets pedido to the chat value on a qty_mismatch", () => {
    const qty = ledger.find((c) => c.kind === "qty_mismatch")!;
    const out = correctedSheetCsv(seedStock, [qty]);
    const rows = parseSheetCsv(out);
    const row = rows.find((r) => r.rowNo === qty.sheet.row)!;
    expect(row.ordered).toBe(Number(qty.conflict.chat));
    expect(row.raw["revisar_bolete"]).toBe(
      `chat línea ${qty.chat.line} dice ${qty.conflict.chat} (antes ${qty.conflict.sheet})`,
    );
  });

  it("keeps a semicolon delimiter and quotes fields that need it", () => {
    const item = { ...ledger[2]!, sheet: { ...ledger[2]!.sheet, row: 2 } };
    const out = correctedSheetCsv('sku;producto;stock;pedido\nA-1;"Arroz; extra";5;3\n', [item]);
    expect(out.split("\n")[0]).toBe("sku;producto;stock;pedido;revisar_bolete");
    expect(out.split("\n")[1]).toBe(
      `A-1;"Arroz; extra";5;${item.conflict.chat};chat línea ${item.chat.line} dice ${item.conflict.chat} (antes ${item.conflict.sheet})`,
    );
    expect(out.endsWith("\n")).toBe(true);
  });
});

describe("buildIcs (R21)", () => {
  const now = new Date("2026-11-28T10:00:00Z");
  it("makes one all-day event per dated item with the chat line", () => {
    const ics = buildIcs(ledger, now);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261127");
    expect(ics).toContain("DTEND;VALUE=DATE:20261128");
    expect(ics).toContain("DTSTAMP:20261128T100000Z");
    expect(ics).toContain("UID:c-m11-2@bolete");
    expect(ics.split("\r\n ").join("")).toMatch(/DESCRIPTION:.*Chat línea 11/);
  });
  it("skips items without a YYYY-MM-DD date and escapes text", () => {
    const undated = { ...ledger[0]!, sheet: { ...ledger[0]!.sheet, fecha_entrega: "viernes" } };
    const odd = {
      ...ledger[1]!,
      sheet: { ...ledger[1]!.sheet, producto: "Arroz, extra; 1kg", fecha_entrega: "2026-11-30" },
    };
    const ics = buildIcs([undated, odd], now);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("Arroz\\, extra\\; 1kg");
    expect(ics).toContain("DTEND;VALUE=DATE:20261201");
  });
  it("lines are CRLF and at most 75 octets", () => {
    const long = { ...ledger[0]!, summary: "x".repeat(300) };
    const lines = buildIcs([long], now).split("\r\n");
    for (const l of lines) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });
});
