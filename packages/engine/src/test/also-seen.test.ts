import { describe, expect, it } from "vitest";
import { alsoSeen } from "@/lib/also-seen";
import seedChat from "@/data/seed/andina-chat.txt?raw";
import seedStock from "@/data/seed/andina-stock.csv?raw";

describe("alsoSeen", () => {
  it("collects promises, overdue and oversold from the files", () => {
    const r = alsoSeen(seedChat, seedStock, new Date(2026, 10, 28));
    expect(r.promises.length).toBe(1);
    expect(r.overdue.map((o) => o.rowNo)).toEqual([2, 4, 9]);
    expect(r.oversold).toEqual([]);
  });
  it("returns empty lists for unreadable files", () => {
    expect(alsoSeen("nada", "nada", new Date())).toEqual({
      promises: [],
      overdue: [],
      oversold: [],
    });
  });
});
