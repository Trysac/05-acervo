import { describe, expect, it } from "vitest";
import { estimateUsd, formatUsd, reviewSpend } from "@/lib/pricing";
import type { RunInfo } from "@/lib/detection";

const run: RunInfo = {
  model: "gemini-3.8-flash",
  latencyMs: 4_200,
  tokensIn: 10_000,
  tokensOut: 2_000,
  promptId: "contradiction-v1",
  promptHash: "abc",
  messages: 20,
  rows: 16,
  pairs: 5,
};

describe("pricing (R24)", () => {
  it("prices a known model per million tokens", () => {
    // 10k in at 0.75/M + 2k out at 3.75/M = 0.0075 + 0.0075
    expect(estimateUsd("gemini-3.8-flash", 10_000, 2_000)).toBeCloseTo(0.015, 6);
  });
  it("returns null for a model with no known price", () => {
    expect(estimateUsd("modelo-x", 10, 10)).toBeNull();
  });
  it("adds media and question calls to the review", () => {
    const s = reviewSpend(
      { ...run, media: { sent: 2, read: 2, tokensIn: 2_000, tokensOut: 400, latencyMs: 3_000 } },
      { tokensIn: 1_000, tokensOut: 100, latencyMs: 800, calls: 1 },
    );
    expect(s.seconds).toBeCloseTo(8, 6);
    expect(s.tokens).toBe(15_500);
    expect(s.usd).toBeCloseTo((13_000 * 0.75 + 2_500 * 3.75) / 1e6, 9);
  });
  it("formats tiny costs without rounding them to zero", () => {
    expect(formatUsd(0.0153)).toBe("US$ 0.015");
    expect(formatUsd(0.00004)).toBe("menos de US$ 0.001");
    expect(formatUsd(1.234)).toBe("US$ 1.23");
  });
});
