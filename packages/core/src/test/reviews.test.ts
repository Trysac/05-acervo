import { describe, expect, it } from "vitest";
import { toSummary, type Review } from "../index";
import { ADAPTERS } from "./adapters";

const review = (tenantId: string, id: string, createdAt: string): Review => ({
  id,
  tenantId,
  module: "operations",
  createdAt,
  source: "live",
  costUsd: 0.0018,
  counts: { contradictions: 1 },
  findings: { contradictions: [{ id: "c1" }] },
});

describe.each(ADAPTERS)("ReviewRepository on %s (R4)", (_name, make) => {
  it("saves and reads back a review for its tenant", async () => {
    const { reviews } = await make();
    const r = review("t-a", "r1", "2026-11-29T10:00:00.000Z");
    await reviews.save("t-a", r);
    expect(await reviews.get("t-a", "r1")).toEqual(r);
  });

  it("keeps fallbackReason when present", async () => {
    const { reviews } = await make();
    const r = {
      ...review("t-a", "r1", "2026-11-29T10:00:00.000Z"),
      source: "sample" as const,
      fallbackReason: "demo_miss",
    };
    await reviews.save("t-a", r);
    expect(await reviews.get("t-a", "r1")).toEqual(r);
  });

  it("refuses to save a review whose tenant differs from the scope", async () => {
    const { reviews } = await make();
    await expect(
      reviews.save("t-a", review("t-b", "r1", "2026-11-29T10:00:00.000Z")),
    ).rejects.toThrow();
    expect(await reviews.get("t-b", "r1")).toBeNull();
  });

  it("lists newest first, only the tenant's own", async () => {
    const { reviews } = await make();
    await reviews.save("t-a", review("t-a", "r1", "2026-11-29T09:00:00.000Z"));
    await reviews.save("t-a", review("t-a", "r2", "2026-11-29T11:00:00.000Z"));
    await reviews.save("t-b", review("t-b", "r3", "2026-11-29T10:00:00.000Z"));
    expect((await reviews.list("t-a")).map((r) => r.id)).toEqual(["r2", "r1"]);
    expect((await reviews.list("t-b")).map((r) => r.id)).toEqual(["r3"]);
  });

  it("breaks a createdAt tie by save order, not by id (C-2)", async () => {
    const { reviews } = await make();
    const at = "2026-11-30T10:00:00.000Z";
    const ids = Array.from({ length: 12 }, (_, i) => `x${i + 1}`);
    for (const id of ids) await reviews.save("t-a", review("t-a", id, at));
    expect((await reviews.list("t-a")).map((r) => r.id)).toEqual([...ids].reverse());
  });

  it("tenant B cannot read, list, overwrite or delete tenant A's review", async () => {
    const { reviews } = await make();
    const a = review("t-a", "r1", "2026-11-29T10:00:00.000Z");
    await reviews.save("t-a", a);

    expect(await reviews.get("t-b", "r1")).toBeNull();
    expect(await reviews.list("t-b")).toEqual([]);
    await expect(
      reviews.save("t-b", review("t-b", "r1", "2026-11-29T12:00:00.000Z")),
    ).rejects.toThrow();
    expect(await reviews.softDelete("t-b", "r1", "2026-11-29T12:00:00.000Z")).toBe(false);
    expect(await reviews.countSince("t-b", "2026-11-29T00:00:00.000Z")).toBe(0);

    expect(await reviews.get("t-a", "r1")).toEqual(a);
  });

  it("soft-deletes: gone from get and list, still counted for quota, second delete is false", async () => {
    const { reviews } = await make();
    await reviews.save("t-a", review("t-a", "r1", "2026-11-29T10:00:00.000Z"));
    expect(await reviews.softDelete("t-a", "r1", "2026-11-29T12:00:00.000Z")).toBe(true);
    expect(await reviews.get("t-a", "r1")).toBeNull();
    expect(await reviews.list("t-a")).toEqual([]);
    expect(await reviews.countSince("t-a", "2026-11-29T00:00:00.000Z")).toBe(1);
    expect(await reviews.softDelete("t-a", "r1", "2026-11-29T13:00:00.000Z")).toBe(false);
  });

  it("countSince counts only at or after the timestamp", async () => {
    const { reviews } = await make();
    await reviews.save("t-a", review("t-a", "r0", "2026-11-28T23:59:59.999Z"));
    await reviews.save("t-a", review("t-a", "r1", "2026-11-29T00:00:00.000Z"));
    await reviews.save("t-a", review("t-a", "r2", "2026-11-29T08:00:00.000Z"));
    expect(await reviews.countSince("t-a", "2026-11-29T00:00:00.000Z")).toBe(2);
  });

  it("saveWithinLimit saves under the limit and refuses at it, deleted reviews included", async () => {
    const { reviews } = await make();
    const since = "2026-11-29T00:00:00.000Z";
    expect(
      await reviews.saveWithinLimit(
        "t-a",
        review("t-a", "r1", "2026-11-29T01:00:00.000Z"),
        since,
        2,
      ),
    ).toBe(true);
    await reviews.softDelete("t-a", "r1", "2026-11-29T02:00:00.000Z");
    expect(
      await reviews.saveWithinLimit(
        "t-a",
        review("t-a", "r2", "2026-11-29T03:00:00.000Z"),
        since,
        2,
      ),
    ).toBe(true);
    expect(
      await reviews.saveWithinLimit(
        "t-a",
        review("t-a", "r3", "2026-11-29T04:00:00.000Z"),
        since,
        2,
      ),
    ).toBe(false);
    expect(await reviews.get("t-a", "r3")).toBeNull();
    expect(await reviews.countSince("t-a", since)).toBe(2);
  });

  it("saveWithinLimit counts only the scoped tenant and refuses a foreign review", async () => {
    const { reviews } = await make();
    const since = "2026-11-29T00:00:00.000Z";
    await reviews.save("t-b", review("t-b", "b1", "2026-11-29T01:00:00.000Z"));
    expect(
      await reviews.saveWithinLimit(
        "t-a",
        review("t-a", "a1", "2026-11-29T02:00:00.000Z"),
        since,
        1,
      ),
    ).toBe(true);
    await expect(
      reviews.saveWithinLimit("t-a", review("t-b", "b2", "2026-11-29T03:00:00.000Z"), since, 9),
    ).rejects.toThrow();
    expect(await reviews.get("t-b", "b2")).toBeNull();
  });

  it("returns copies, so callers cannot mutate stored reviews", async () => {
    const { reviews } = await make();
    await reviews.save("t-a", review("t-a", "r1", "2026-11-29T10:00:00.000Z"));
    const got = (await reviews.get("t-a", "r1"))!;
    got.counts["contradictions"] = 99;
    expect((await reviews.get("t-a", "r1"))!.counts["contradictions"]).toBe(1);
  });
});

describe("toSummary", () => {
  it("drops tenantId and findings", () => {
    const s = toSummary(review("t-a", "r1", "2026-11-29T10:00:00.000Z"));
    expect(s).toEqual({
      id: "r1",
      module: "operations",
      createdAt: "2026-11-29T10:00:00.000Z",
      source: "live",
      costUsd: 0.0018,
      counts: { contradictions: 1 },
    });
  });
});
