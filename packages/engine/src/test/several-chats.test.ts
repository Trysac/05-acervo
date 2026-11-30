import { describe, expect, it } from "vitest";
import type { LlmPort } from "@/engine";
import { runDetection } from "@/lib/detection";
import { correctedSheetCsv } from "@/lib/exports";
import { chatLabel } from "@/lib/to-ui";

// Fictional data only (Distribuidora Andina). Cassette answers, never a live call.
const SALES =
  "26/11/2026, 08:05 - Celia: Bodega Sur tiene confirmadas 40 cajas de aceite vegetal 900ml.";
const ROUTES = [
  "26/11/2026, 07:00 - Beto: Buen día equipo.",
  "26/11/2026, 09:30 - Minimarket Los Pinos: Necesito 90 bolsas de arroz extra 1kg.",
].join("\n");
const CSV = [
  "sku,producto,stock,cliente,pedido",
  "ACE-900,Aceite Vegetal 900ml,12,Bodega Sur,40",
  "ARR-1K,Arroz Extra 1kg,420,Minimarket Los Pinos,60",
].join("\n");
const usage = { model: "fake", tokensIn: 1, tokensOut: 1, latencyMs: 1 };

const item = (messageId: string, rowNo: number, kind: string) => ({
  messageId,
  rowNo,
  kind,
  summaryEs: "Resumen.",
  confidence: "verificado",
  missing: [],
  tier: "azul",
});

describe("several chats per review (R28)", () => {
  it("reads all chats, keeps m<line> for the first and c<k>-m<line> for the others", async () => {
    const seen: string[] = [];
    const llm: LlmPort = {
      async classify(req) {
        seen.push(...req.pairs.map((p) => `${p.messageId}|${p.rowNo}`));
        return {
          text: JSON.stringify({
            contradictions: [item("m1", 2, "stock_short"), item("c2-m2", 3, "qty_mismatch")],
          }),
          usage,
        };
      },
    };
    const res = await runDetection(SALES, CSV, llm, {
      chatName: "ventas.txt",
      extraChats: [{ name: "rutas.txt", text: ROUTES }],
    });
    expect(seen.sort()).toEqual(["c2-m2|3", "m1|2"]);
    expect(res.source).toBe("live");
    expect(res.run?.chats).toBe(2);
    expect(res.run?.messages).toBe(3);
    const [a, b] = res.items;
    expect(a!.id).toBe("c-m1-2");
    expect(chatLabel(a!.chat)).toBe("Chat ventas.txt · línea 1");
    expect(b!.id).toBe("c-c2-m2-3");
    expect(chatLabel(b!.chat)).toBe("Chat rutas.txt · línea 2");
    expect(correctedSheetCsv(CSV, [b!]).split("\n")[2]).toContain("chat rutas.txt línea 2");
  });

  it("caps the pairs at 40 across all chats", async () => {
    const lines = (n: number, start: number) =>
      Array.from(
        { length: n },
        (_, i) =>
          `26/11/2026, 10:${String(i).padStart(2, "0")} - Celia: ${start + i} cajas de aceite vegetal 900ml.`,
      ).join("\n");
    let sent = 0;
    await runDetection(
      lines(30, 1),
      CSV,
      {
        classify: async (req) => {
          sent = req.pairs.length;
          return { text: '{"contradictions": []}', usage };
        },
      },
      { extraChats: [{ name: "b.txt", text: lines(30, 100) }] },
    );
    expect(sent).toBe(40);
  });

  it("names no chat when there is only one", async () => {
    const res = await runDetection(SALES, CSV, {
      classify: async () => ({
        text: JSON.stringify({ contradictions: [item("m1", 2, "stock_short")] }),
        usage,
      }),
    });
    expect(res.items[0]!.chat.file).toBeUndefined();
    expect(chatLabel(res.items[0]!.chat)).toBe("Chat · línea 1");
    expect(res.run?.chats).toBeUndefined();
  });
});
