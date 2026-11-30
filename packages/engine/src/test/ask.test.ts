import { describe, expect, it } from "vitest";
import { parseChatExport, parseSheetCsv } from "@/engine";
import {
  askBoleteLocal,
  keepSentCitations,
  retrieve,
  ASK_MAX_MESSAGES,
  ASK_MAX_ROWS,
  NOT_FOUND,
  ASK_FAILED,
} from "@/lib/ask";
import seedChat from "@/data/seed/andina-chat.txt?raw";
import seedStock from "@/data/seed/andina-stock.csv?raw";

// Fictional data only (Distribuidora Andina): the seed files.
const messages = parseChatExport(seedChat);
const rows = parseSheetCsv(seedStock);

describe("retrieve (R19)", () => {
  it("finds the lines and rows that share words with the question", () => {
    const ctx = retrieve("¿Cuánto aceite pidió Bodega Sur?", messages, rows);
    expect(ctx.rows.map((r) => r.sku)).toContain("ACE-900");
    expect(ctx.messages.length).toBeGreaterThan(0);
    expect(ctx.messages.every((m) => /aceite|bodega|sur/i.test(`${m.author} ${m.text}`))).toBe(
      true,
    );
  });
  it("sends at most 30 messages and 20 rows, in file order", () => {
    const many = Array.from(
      { length: 50 },
      (_, i) => `26/11/2026, 09:${String(i).padStart(2, "0")} - Luis: aceite ${i}`,
    ).join("\n");
    const csv = [
      "sku,producto,stock",
      ...Array.from({ length: 40 }, (_, i) => `A-${i},Aceite ${i},${i}`),
    ].join("\n");
    const ctx = retrieve("aceite", parseChatExport(many), parseSheetCsv(csv));
    expect(ctx.messages).toHaveLength(ASK_MAX_MESSAGES);
    expect(ctx.rows).toHaveLength(ASK_MAX_ROWS);
    const lines = ctx.messages.map((m) => m.lineNo);
    expect([...lines].sort((a, b) => a - b)).toEqual(lines);
  });
  it("finds nothing for words the files do not hold", () => {
    const ctx = retrieve("¿y el helicóptero?", messages, rows);
    expect(ctx).toEqual({ messages: [], rows: [] });
  });
});

describe("keepSentCitations (R19)", () => {
  const ctx = retrieve("aceite Bodega Sur", messages, rows);
  const line = ctx.messages[0]!.lineNo;
  const row = ctx.rows[0]!.rowNo;
  it("drops citations to lines or rows that were not sent", () => {
    const out = keepSentCitations(
      {
        answerEs: "Pidió 40.",
        citations: [{ lineNo: line }, { lineNo: 999 }, { rowNo: row }, { rowNo: 77 }],
      },
      ctx,
    );
    expect(out).toEqual({ answerEs: "Pidió 40.", citations: [{ lineNo: line }, { rowNo: row }] });
  });
  it("answers not found when no citation survives", () => {
    expect(keepSentCitations({ answerEs: "Inventado", citations: [{ lineNo: 999 }] }, ctx)).toEqual(
      {
        answerEs: NOT_FOUND,
        citations: [],
      },
    );
  });
});

describe("askBoleteLocal (R19)", () => {
  it("does not call the model when nothing was retrieved", async () => {
    let calls = 0;
    const out = await askBoleteLocal("¿y el helicóptero?", seedChat, seedStock, async () => {
      calls++;
      return { answerEs: "x", citations: [] };
    });
    expect(calls).toBe(0);
    expect(out.answerEs).toBe(NOT_FOUND);
  });
  it("sends only retrieved text and keeps valid citations", async () => {
    let sent = "";
    const out = await askBoleteLocal(
      "¿Cuánto aceite hay en stock?",
      seedChat,
      seedStock,
      async (context) => {
        sent = context;
        const row = /^F(\d+) .*ACE-900/m.exec(context)?.[1];
        return { answerEs: "Hay 12 en stock.", citations: [{ rowNo: Number(row) }] };
      },
    );
    expect(sent).toContain("ACE-900");
    expect(sent).not.toContain("LAV-750");
    expect(out).toEqual({ answerEs: "Hay 12 en stock.", citations: [{ rowNo: 2 }] });
  });
  it("says it could not ask when the model fails, without guessing", async () => {
    const out = await askBoleteLocal("aceite", seedChat, seedStock, async () => {
      throw new Error("http_500");
    });
    expect(out).toEqual({ answerEs: ASK_FAILED, citations: [] });
  });
});
