import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scoreEval, type EvalCase, type Cassette } from "@/lib/eval";

const dir = join(process.cwd(), "evals");
const load = <T>(sub: string, ext = ".json") =>
  Object.fromEntries(
    readdirSync(join(dir, sub))
      .filter((f) => f.endsWith(ext))
      .map((f) => [
        f.slice(0, -ext.length),
        JSON.parse(readFileSync(join(dir, sub, f), "utf8")) as T,
      ]),
  );

const cases = Object.values(load<EvalCase>("cases"));
const cassettes = load<Cassette>("cassettes");
const baseline = JSON.parse(readFileSync(join(dir, "baseline.json"), "utf8")) as Record<
  string,
  { precision: number; recall: number }
>;

describe("eval set over recorded cassettes (R32)", () => {
  it("has dev and held-out cases", () => {
    expect(cases.some((c) => c.split === "dev")).toBe(true);
    expect(cases.some((c) => c.split === "heldout")).toBe(true);
  });

  it("scores precision and recall per case and per prompt version", async () => {
    const r = await scoreEval(cases, cassettes);
    expect(r.missing).toEqual([]);
    const seed = r.cases.find((c) => c.id === "andina-seed")!;
    expect(seed.promptId).toBe("contradiction-v2");
    expect(seed).toMatchObject({ tp: 3, fp: 0, fn: 0 });
    expect(Object.keys(r.prompts).sort()).toEqual(["contradiction-v1", "contradiction-v2"]);
  });

  it("counts a wrong or missing finding against the score", async () => {
    const c: EvalCase = {
      id: "x",
      split: "dev",
      chat: "26/11/2026, 08:05 - Celia: Anotado el arroz extra 1kg para Minimarket Los Pinos.",
      sheet:
        "sku,producto,stock,cliente,pedido\nARR-1K,Arroz Extra 1kg,420,Minimarket Los Pinos,60",
      expected: [{ kind: "qty_mismatch", messageId: "m1", rowNo: 2 }],
    };
    const text = JSON.stringify({
      contradictions: [
        {
          messageId: "m1",
          rowNo: 2,
          kind: "stock_short",
          summaryEs: "s",
          confidence: "verificado",
          missing: [],
          tier: "azul",
        },
      ],
    });
    const usage = { model: "fake", tokensIn: 1, tokensOut: 1, latencyMs: 1 };
    const r = await scoreEval([c], { "x@contradiction-v1": { text, usage } });
    expect(r.cases[0]).toMatchObject({ tp: 0, fp: 1, fn: 1 });
  });

  it("does not fall below the committed baseline (dev split only)", async () => {
    const r = await scoreEval(cases, cassettes);
    for (const [id, base] of Object.entries(baseline)) {
      expect(r.prompts[id]!.dev.precision).toBeGreaterThanOrEqual(base.precision);
      expect(r.prompts[id]!.dev.recall).toBeGreaterThanOrEqual(base.recall);
    }
    expect(Object.keys(baseline).length).toBeGreaterThan(0);
  });
});
