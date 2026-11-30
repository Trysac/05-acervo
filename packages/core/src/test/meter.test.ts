import { describe, expect, it } from "vitest";
import type { GenAiCall } from "../index";
import { ADAPTERS } from "./adapters";

const call = (ts: string, cost: number): GenAiCall => ({
  ts,
  "gen_ai.provider.name": "demo",
  "gen_ai.operation.name": "chat",
  "gen_ai.request.model": "gemini-3.8-flash",
  "gen_ai.usage.input_tokens": 900,
  "gen_ai.usage.output_tokens": 300,
  "acervo.cost_usd": cost,
  "acervo.latency_ms": 1200,
});

describe.each(ADAPTERS)("MeterPort on %s (R7, R8)", (_name, make) => {
  it("records calls and returns them with every attribute", async () => {
    const { meter } = await make();
    const c = call("2026-11-29T10:00:00.000Z", 0.0018);
    await meter.record("t-a", c);
    expect(await meter.calls("t-a", "2026-11-29T00:00:00.000Z")).toEqual([c]);
  });

  it("sums spend since a timestamp, per tenant", async () => {
    const { meter } = await make();
    await meter.record("t-a", call("2026-11-28T23:00:00.000Z", 1));
    await meter.record("t-a", call("2026-11-29T01:00:00.000Z", 0.25));
    await meter.record("t-a", call("2026-11-29T02:00:00.000Z", 0.5));
    await meter.record("t-b", call("2026-11-29T03:00:00.000Z", 7));
    expect(await meter.spentSince("t-a", "2026-11-29T00:00:00.000Z")).toBeCloseTo(0.75, 10);
    expect(await meter.spentSince("t-b", "2026-11-29T00:00:00.000Z")).toBeCloseTo(7, 10);
    expect(await meter.spentSince("t-c", "2026-11-29T00:00:00.000Z")).toBe(0);
  });

  it("reserves only while spend plus holds plus the reserve stays within the limit (S-2)", async () => {
    const { meter } = await make();
    const since = "2026-11-29T00:00:00.000Z";
    const ts = "2026-11-29T10:00:00.000Z";
    await meter.record("t-a", call("2026-11-29T01:00:00.000Z", 0.02));
    const [h1, h2] = await Promise.all([
      meter.reserve("t-a", ts, 0.02, since, 0.05),
      meter.reserve("t-a", ts, 0.02, since, 0.05),
    ]);
    expect([h1, h2].filter((h) => h !== null)).toHaveLength(1);
    expect(await meter.spentSince("t-a", since)).toBeCloseTo(0.04, 10);
    // Holds count towards spend but are not calls.
    expect(await meter.calls("t-a", since)).toHaveLength(1);
    // Another tenant's budget is untouched.
    expect(await meter.reserve("t-b", ts, 0.02, since, 0.05)).not.toBeNull();
  });

  it("settles a hold into the actual call, or releases it", async () => {
    const { meter } = await make();
    const since = "2026-11-29T00:00:00.000Z";
    const ts = "2026-11-29T10:00:00.000Z";
    const hold = await meter.reserve("t-a", ts, 0.02, since, 0.05);
    expect(hold).not.toBeNull();
    const c = call(ts, 0.0018);
    await meter.settle("t-a", hold!, c);
    expect(await meter.calls("t-a", since)).toEqual([c]);
    expect(await meter.spentSince("t-a", since)).toBeCloseTo(0.0018, 10);
    const other = await meter.reserve("t-a", ts, 0.02, since, 0.05);
    // Another tenant cannot release or settle it.
    await meter.release("t-b", other!);
    expect(await meter.spentSince("t-a", since)).toBeCloseTo(0.0218, 10);
    await meter.release("t-a", other!);
    expect(await meter.spentSince("t-a", since)).toBeCloseTo(0.0018, 10);
  });

  it("tenant B never sees tenant A's calls", async () => {
    const { meter } = await make();
    await meter.record("t-a", call("2026-11-29T10:00:00.000Z", 0.1));
    expect(await meter.calls("t-b", "2026-11-29T00:00:00.000Z")).toEqual([]);
  });
});
