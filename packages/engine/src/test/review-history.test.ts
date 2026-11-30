import { describe, expect, it } from "vitest";
import { ledger } from "@/data/ledger";
import { addReview, MAX_REVIEWS, newestFirst, trend, type ReviewEntry } from "@/lib/review-history";

const entry = (n: number, atRisk: number | null = n * 10): ReviewEntry => ({
  at: `2026-11-${String(n).padStart(2, "0")}T10:00:00.000Z`,
  items: n,
  atRisk,
  source: "chat.txt",
});

describe("review history (T31, R34)", () => {
  it("lists newest first", () => {
    expect(newestFirst([entry(1), entry(3), entry(2)]).map((e) => e.items)).toEqual([3, 2, 1]);
  });
  it("keeps at most 30 reviews, dropping the oldest", () => {
    let list: ReviewEntry[] = [];
    for (let i = 1; i <= 35; i++) list = addReview(list, entry(i));
    expect(list).toHaveLength(MAX_REVIEWS);
    expect(MAX_REVIEWS).toBe(30);
    expect(list[0]!.items).toBe(6);
    expect(list.at(-1)!.items).toBe(35);
  });
  it("builds the trend of S/ at risk in time order, skipping reviews without a figure", () => {
    expect(trend([entry(3, 30), entry(1, 10), entry(2, null)])).toEqual([10, 30]);
  });
  it("summarises a ledger into an entry", async () => {
    const { reviewEntry } = await import("@/lib/review-history");
    const e = reviewEntry(ledger, "2026-11-28T10:00:00.000Z", "chat.txt");
    expect(e).toMatchObject({ items: ledger.length, source: "chat.txt" });
  });
});
