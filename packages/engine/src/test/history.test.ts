import { describe, expect, it } from "vitest";
import { applyDismissed, compareRuns, itemKey } from "@/lib/history";
import { ledger } from "@/data/ledger";

// Fictional data only (Distribuidora Andina): the seeded ledger.
const [ace, arr, det] = ledger as [(typeof ledger)[0], (typeof ledger)[0], (typeof ledger)[0]];

describe("compare with the previous upload (R18)", () => {
  it("keys an item by kind, sku and client, ignoring case and spaces", () => {
    expect(itemKey(ace)).toBe(
      `${ace.kind}|${ace.sheet.sku.toLowerCase()}|${(ace.sheet.cliente ?? "").toLowerCase().trim()}`,
    );
    const moved = { ...ace, id: "other", chat: { ...ace.chat, line: 99 } };
    expect(itemKey(moved)).toBe(itemKey(ace));
  });
  it("splits items into new, still open and resolved", () => {
    const res = compareRuns([ace, arr], [arr, det]);
    expect(res!.nuevas.map((c) => c.id)).toEqual([det.id]);
    expect(res!.siguen.map((c) => c.id)).toEqual([arr.id]);
    expect(res!.resueltas.map((c) => c.id)).toEqual([ace.id]);
  });
  it("reports nothing to compare without a previous run", () => {
    expect(compareRuns(null, [ace])).toBeNull();
  });
});

describe("dismissed items (R22)", () => {
  it("drops dismissed keys and refills the first three from the held ones", () => {
    const [a, b, c] = ledger;
    const d = { ...c!, id: "c-x", sheet: { ...c!.sheet, sku: "LEC-400" } };
    const out = applyDismissed([a!, b!, c!], [d], [itemKey(b!)]);
    expect(out.items.map((x) => x.id)).toEqual([a!.id, c!.id, "c-x"]);
    expect(out.more).toEqual([]);
    expect(out.hidden.map((x) => x.id)).toEqual([b!.id]);
  });
  it("changes nothing with no dismissed keys", () => {
    const out = applyDismissed(ledger, [], []);
    expect(out.items).toEqual(ledger);
    expect(out.hidden).toEqual([]);
  });
});
