import { describe, expect, it } from "vitest";
import { hashPrompt, type LlmPort } from "@/engine";
import v1 from "@/engine/contradiction-v1.md?raw";
import v2 from "@/engine/contradiction-v2.md?raw";
import { runDetection } from "@/lib/detection";
import { moneyAtRisk } from "@/lib/money";
import { contradictionPrompt, promptIdForHeader } from "@/lib/prompts";

// Fictional data only (Distribuidora Andina). Cassette: a recorded-shape answer, never a live call.
const CHAT = [
  "26/11/2026, 08:05 - Celia: Con Bodega Sur quedamos en 7.50 la caja de aceite vegetal 900ml.",
  "26/11/2026, 09:30 - Minimarket Los Pinos: El arroz extra 1kg llévalo a Av. Grau 455, ya no a la tienda.",
].join("\n");
const CSV = [
  "sku,producto,stock,cliente,pedido,fecha_entrega,precio,direccion",
  "ACE-900,Aceite Vegetal 900ml,60,Bodega Sur,40,2026-11-27,8.50,Jr. Ayacucho 120",
  "ARR-1K,Arroz Extra 1kg,420,Minimarket Los Pinos,60,2026-11-30,4.20,Calle Lima 310",
].join("\n");
const usage = { model: "fake", tokensIn: 1, tokensOut: 1, latencyMs: 1 };

const cassette = (seen: string[]): LlmPort => ({
  async classify(req) {
    seen.push(req.promptId);
    const id = (row: number) => req.pairs.find((p) => p.rowNo === row)!.messageId;
    return {
      text: JSON.stringify({
        contradictions: [
          {
            messageId: id(2),
            rowNo: 2,
            kind: "price_mismatch",
            summaryEs: "El chat acuerda la caja a 7.50 y la planilla factura 8.50.",
            confidence: "verificado",
            missing: [],
            tier: "rojo",
          },
          {
            messageId: id(3),
            rowNo: 3,
            kind: "address_mismatch",
            summaryEs:
              "El cliente pide entregar en Av. Grau 455 y la planilla dice Calle Lima 310.",
            confidence: "verificado",
            missing: [],
            tier: "rojo",
          },
        ],
      }),
      usage,
    };
  },
});

describe("contradiction-v2 (R27)", () => {
  it("picks v2 only when the sheet has a price or address column", () => {
    expect(promptIdForHeader(["sku", "producto", "stock"])).toBe("contradiction-v1");
    expect(promptIdForHeader(["sku", "Precio"])).toBe("contradiction-v2");
    expect(promptIdForHeader(["sku", "Dirección"])).toBe("contradiction-v2");
  });

  it("keeps v1 as it was and serves both by id", async () => {
    expect(v1).toMatch(/^---\r?\nid: contradiction-v1/);
    expect(v1).not.toContain("price_mismatch");
    expect(v2).toMatch(/^---\r?\nid: contradiction-v2/);
    expect(await hashPrompt(v1)).not.toBe(await hashPrompt(v2));
    expect(contradictionPrompt("contradiction-v2")).toBe(v2);
    expect(contradictionPrompt("toString")).toBeNull();
  });

  it("reports price and address mismatches with the cited values and money at risk", async () => {
    const seen: string[] = [];
    const res = await runDetection(CHAT, CSV, cassette(seen));
    expect(seen).toEqual(["contradiction-v2"]);
    expect(res.run?.promptId).toBe("contradiction-v2");
    expect(res.run?.promptHash).toBe(await hashPrompt(v2));
    const [price, address] = res.items;
    expect(price!.kind).toBe("price_mismatch");
    expect(price!.conflict).toEqual({ chat: "7.50", sheet: "8.5", sheetField: "precio" });
    expect(moneyAtRisk(price!)).toBeCloseTo(40); // |7.50 - 8.50| x 40
    expect(address!.kind).toBe("address_mismatch");
    expect(address!.sheet.direccion).toBe("Calle Lima 310");
    expect(address!.conflict).toEqual({
      chat: "Av. Grau 455",
      sheet: "Calle Lima 310",
      sheetField: "direccion",
    });
    expect(moneyAtRisk(address!)).toBeNull();
  });

  it("still sends v1 for a sheet without price or address", async () => {
    const seen: string[] = [];
    const csv =
      "sku,producto,stock,cliente,pedido\nACE-900,Aceite Vegetal 900ml,12,Bodega Sur,40\n";
    const res = await runDetection(CHAT, csv, {
      classify: async (req) => {
        seen.push(req.promptId);
        return { text: '{"contradictions": []}', usage };
      },
    });
    expect(seen).toEqual(["contradiction-v1"]);
    expect(res.run?.promptHash).toBe(await hashPrompt(v1));
  });
});
