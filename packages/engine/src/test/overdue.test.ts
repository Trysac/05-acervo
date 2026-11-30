import { describe, expect, it } from "vitest";
import { findOverdue, parseChatExport, parseSheetCsv } from "@/engine";
import seedChat from "@/data/seed/andina-chat.txt?raw";
import seedStock from "@/data/seed/andina-stock.csv?raw";

const TODAY = new Date(2026, 10, 28); // sáb 28/11, injected

describe("overdue rows (R30)", () => {
  const out = findOverdue(parseSheetCsv(seedStock), parseChatExport(seedChat), TODAY);
  it("lists rows due before today with no delivered message, as supuesto", () => {
    expect(out.map((o) => o.rowNo)).toEqual([2, 4, 9]);
    expect(out.every((o) => o.confidence === "supuesto")).toBe(true);
  });
  it("skips a row whose client wrote that it arrived", () => {
    expect(out.find((o) => o.client === "Panadería Estrella")).toBeUndefined();
  });
  it("cites the row and the last chat mention", () => {
    const aceite = out.find((o) => o.rowNo === 2)!;
    expect(aceite.dueDate).toBe("2026-11-27");
    expect(aceite.lastMention).toMatchObject({ lineNo: 11, author: "Celia" });
  });
  it("gives null mention when the chat never names the row", () => {
    const rows = parseSheetCsv(
      "sku,producto,stock,cliente,pedido,fecha_entrega\nX-1,Cosa,1,Nadie,1,2026-11-01",
    );
    expect(findOverdue(rows, parseChatExport(seedChat), TODAY)[0]!.lastMention).toBeNull();
  });
  it("does not flag rows due today or later", () => {
    expect(
      findOverdue(parseSheetCsv(seedStock), parseChatExport(seedChat), new Date(2026, 10, 26))
        .length,
    ).toBe(0);
  });
});
