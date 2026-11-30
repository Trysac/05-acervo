import { describe, expect, it } from "vitest";
import { ledger } from "@/data/ledger";
import { parseChatExport, parseSheetCsv } from "@/engine";
import { clientSummaries, itemsOfClient } from "@/lib/clients";
import seedChat from "@/data/seed/andina-chat.txt?raw";
import seedStock from "@/data/seed/andina-stock.csv?raw";

// Fictional data only (Distribuidora Andina seed).
const rows = parseSheetCsv(seedStock);
const msgs = parseChatExport(seedChat);
const today = new Date("2026-11-28T12:00:00");

describe("clients (T30, R33)", () => {
  const list = clientSummaries({ rows, msgs, items: ledger, today, aliases: {} });

  it("has one entry per sheet client with its row count", () => {
    const names = rows.map((r) => r.client).filter(Boolean);
    expect(list.map((c) => c.name).sort()).toEqual([...new Set(names)].sort());
    for (const c of list) {
      expect(c.rows).toBe(rows.filter((r) => r.client === c.name).length);
    }
  });

  it("counts items per client from the sheet client of each item", () => {
    for (const c of list) {
      expect(c.items.length).toBe(ledger.filter((i) => i.sheet.cliente === c.name).length);
    }
    expect(list.reduce((n, c) => n + c.items.length, 0)).toBeGreaterThan(0);
  });

  it("sorts by S/ at risk, highest first, clients without a figure last", () => {
    const vals = list.map((c) => c.atRisk ?? -1);
    expect(vals).toEqual([...vals].sort((a, b) => b - a));
  });

  it("filters items to one client, ignoring case", () => {
    const name = list.find((c) => c.items.length > 0)!.name;
    expect(itemsOfClient(ledger, name.toUpperCase()).length).toBeGreaterThan(0);
    expect(itemsOfClient(ledger, "nadie")).toEqual([]);
  });

  it("returns nothing for an empty sheet", () => {
    expect(clientSummaries({ rows: [], msgs, items: [], today, aliases: {} })).toEqual([]);
  });
});
