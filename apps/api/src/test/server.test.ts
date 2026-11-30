import { afterEach, describe, expect, it } from "vitest";
import { FakeAuth, MemoryMeter, MemoryReviewRepository } from "@acervo/core";
import { DemoLlm } from "@acervo/module-operations";
import { serve } from "../server";

let close: (() => Promise<void>) | null = null;
afterEach(async () => {
  await close?.();
  close = null;
});

function start(port: number) {
  const server = serve(
    {
      auth: new FakeAuth({}, {}),
      operations: {
        llm: new DemoLlm({}),
        llmProvider: "demo",
        reviews: new MemoryReviewRepository(),
        meter: new MemoryMeter(),
        now: () => new Date("2026-11-29T15:00:00.000Z"),
        newId: () => "x",
      },
    },
    port,
  );
  close = () => new Promise((resolve) => server.close(() => resolve()));
  return new Promise<void>((resolve) => server.once("listening", () => resolve()));
}

describe("local server", () => {
  it("serves the handler on 127.0.0.1", async () => {
    await start(10598);
    const health = await fetch("http://127.0.0.1:10598/v1/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    const denied = await fetch("http://127.0.0.1:10598/v1/operations/reviews", {
      method: "POST",
      headers: { "content-type": "application/json", "accept-language": "en" },
      body: "{}",
    });
    expect(denied.status).toBe(401);
    expect((await denied.json()).error.code).toBe("auth.required");
  });

  it("refuses ports outside 10500-10599", () => {
    expect(() => start(8080)).toThrow(/10500-10599/);
  });
});
