import { describe, expect, it } from "vitest";
import { pastedToCsv, sheetsExportUrl } from "@/lib/paste-sheet";
import { checkSheetText } from "@/lib/read-files";

describe("pasted stock table (R13)", () => {
  it("turns a table copied from Excel or Sheets (tabs) into CSV the parser reads", () => {
    const pasted = "sku\tproducto\tstock\nACE-900\tAceite, 1 L\t12\nARR-1K\tArroz\t420\n";
    const csv = pastedToCsv(pasted);
    expect(csv).toBe('sku,producto,stock\nACE-900,"Aceite, 1 L",12\nARR-1K,Arroz,420');
    const check = checkSheetText(csv);
    expect(check.ok && check.summary).toBe("2 productos, 0 con pedido de cliente");
  });
  it("leaves comma or semicolon text as it is", () => {
    expect(pastedToCsv("sku;producto;stock\nA;B;1")).toBe("sku;producto;stock\nA;B;1");
  });
});

describe("Google Sheets link (R13)", () => {
  it("builds the CSV export URL with the sheet id and tab", () => {
    expect(
      sheetsExportUrl("https://docs.google.com/spreadsheets/d/1AbC_d-9/edit#gid=42"),
    ).toBe("https://docs.google.com/spreadsheets/d/1AbC_d-9/export?format=csv&gid=42");
    expect(sheetsExportUrl("https://docs.google.com/spreadsheets/d/XYZ/edit?usp=sharing")).toBe(
      "https://docs.google.com/spreadsheets/d/XYZ/export?format=csv&gid=0",
    );
  });
  it("refuses any other host or path", () => {
    expect(sheetsExportUrl("https://evil.example/spreadsheets/d/XYZ")).toBeNull();
    expect(sheetsExportUrl("https://docs.google.com.evil.example/spreadsheets/d/XYZ")).toBeNull();
    expect(sheetsExportUrl("http://docs.google.com/spreadsheets/d/XYZ")).toBeNull();
    expect(sheetsExportUrl("https://docs.google.com/document/d/XYZ")).toBeNull();
    expect(sheetsExportUrl("no es un link")).toBeNull();
  });
});
