import { describe, expect, it } from "vitest";
import type { ClassifyRequest } from "@acervo/engine";
import { DemoLlm, DemoMissError, evalRecordings, requestKey } from "../index";

const req: ClassifyRequest = {
  promptId: "contradiction-v1",
  promptHash: "abc",
  pairs: [
    {
      messageId: "m5",
      rowNo: 2,
      matchedOn: "sku",
      chat: { author: "Celia", ts: "2026-11-26T08:05:00", text: "40 cajas" },
      row: { sku: "A1", stock: "10" },
    },
  ],
};

describe("requestKey", () => {
  it("is SHA-256 hex and ignores object key order", async () => {
    const shuffled = JSON.parse(
      JSON.stringify({
        pairs: req.pairs.map((p) => ({ ...p, row: { stock: "10", sku: "A1" } })),
        promptHash: "abc",
        promptId: "contradiction-v1",
      }),
    ) as ClassifyRequest;
    const k = await requestKey(req);
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(await requestKey(shuffled)).toBe(k);
  });

  it("changes when any value changes", async () => {
    const other = { ...req, promptHash: "abd" };
    expect(await requestKey(other)).not.toBe(await requestKey(req));
  });
});

describe("DemoLlm (R6)", () => {
  it("answers a recorded request with the recording", async () => {
    const rec = {
      text: '{"items":[]}',
      usage: { model: "gemini-3.8-flash", tokensIn: 1, tokensOut: 2, latencyMs: 3 },
    };
    const llm = new DemoLlm({ [await requestKey(req)]: rec });
    expect(await llm.classify(req)).toEqual(rec);
  });

  it("throws DemoMissError for an unrecorded request", async () => {
    await expect(new DemoLlm({}).classify(req)).rejects.toBeInstanceOf(DemoMissError);
  });
});

describe("evalRecordings", () => {
  it("has one recording per eval case, each with a cassette's usage", async () => {
    const recs = await evalRecordings();
    const values = Object.values(recs);
    expect(values).toHaveLength(5);
    for (const r of values) {
      expect(r.usage.model).toBe("gemini-3.8-flash");
      expect(() => JSON.parse(r.text) as unknown).not.toThrow();
    }
  });
});
