import { describe, expect, it } from "vitest";
import type { LlmPort } from "@/engine";
import { runDetection } from "@/lib/detection";
import { chatConflictValue, shortTimestamp } from "@/lib/to-ui";

// Fictional data only (Distribuidora Andina). No real chat export.
const CHAT = [
  "26/11/2026, 08:05 - Celia: Bodega Sur tiene confirmadas sus 40 cajas de aceite vegetal 900ml para mañana viernes, sin falta.",
  "26/11/2026, 09:30 - Minimarket Los Pinos: Necesito el arroz extra 1kg antes del viernes, por favor.",
].join("\n");
const CSV = [
  "sku,producto,stock,cliente,pedido,fecha_entrega",
  "ACE-900,Aceite Vegetal 900ml,12,Bodega Sur,40,2026-11-27",
  "ARR-1K,Arroz Extra 1kg,420,Minimarket Los Pinos,60,2026-11-30",
].join("\n");

const usage = { model: "fake", tokensIn: 1, tokensOut: 1, latencyMs: 1 };

/** Echoes a stock_short item for the row-2 candidate pair, citing what it was given. */
const echoLlm: LlmPort = {
  async classify(req) {
    const p = req.pairs.find((x) => x.rowNo === 2)!;
    return {
      text: JSON.stringify({
        contradictions: [
          {
            messageId: p.messageId,
            rowNo: p.rowNo,
            kind: "stock_short",
            summaryEs: "El chat confirma 40 cajas y la planilla tiene 12.",
            confidence: "verificado",
            missing: [],
            tier: "azul",
            draftEs: "Hola, te confirmamos 12 cajas.",
          },
        ],
      }),
      usage,
    };
  },
};

describe("runDetection", () => {
  it("maps a live result to UI items with citations and the conflict values", async () => {
    const res = await runDetection(CHAT, CSV, echoLlm);
    expect(res.source).toBe("live");
    expect(res.items).toHaveLength(1);
    const item = res.items[0]!;
    expect(item.chat.timestamp).toBe("26/11 08:05");
    expect(item.sheet.producto).toBe("Aceite Vegetal 900ml");
    expect(item.conflict).toEqual({ chat: "40", sheet: "12", sheetField: "stock" });
    expect(item.draft).toBe("Hola, te confirmamos 12 cajas.");
  });

  it("falls back to sample data when the LLM call fails", async () => {
    const failing: LlmPort = { classify: () => Promise.reject(new Error("http_503")) };
    const res = await runDetection(CHAT, CSV, failing);
    expect(res.source).toBe("sample");
    expect(res.items).toEqual([]);
  });

  it("falls back to sample data when the files cannot be read", async () => {
    const res = await runDetection("hola", "nada", echoLlm);
    expect(res.source).toBe("sample");
    expect(res.fallbackReason).toBe("unreadable_files");
  });
});

describe("to-ui helpers", () => {
  it("skips product sizes when picking the chat quantity", () => {
    expect(chatConflictValue("sus 40 cajas de aceite 900ml", "stock", "12")).toBe("40");
    expect(chatConflictValue("aceite 900ml, 40 cajas", "stock", "12")).toBe("40");
  });
  it("picks a date phrase for date conflicts", () => {
    expect(
      chatConflictValue("el arroz antes del viernes, por favor", "fecha_entrega", "2026-11-30"),
    ).toBe("antes del viernes");
  });
  it("formats ISO timestamps as day/month hour:minute", () => {
    expect(shortTimestamp("2026-11-26T09:30:00")).toBe("26/11 09:30");
  });
});
