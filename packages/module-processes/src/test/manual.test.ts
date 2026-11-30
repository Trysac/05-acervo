import { describe, expect, it } from "vitest";
import { buildManual, type HistoryEntry, type Procedure } from "../index";

const proc = (key: string, steps: string[], lineNo = 1): Procedure => ({
  key,
  title: key.replace(/-/g, " "),
  author: "Rosa",
  messageId: `m${lineNo}`,
  lineNo,
  steps: steps.map((text, i) => ({
    n: i + 1,
    text,
    quote: `${i + 1}. ${text}`,
    messageId: `m${lineNo}`,
    lineNo: lineNo + i + 1,
  })),
  untranscribed: [],
});

const entry = (reviewId: string, day: number, ...procedures: Procedure[]): HistoryEntry => ({
  reviewId,
  createdAt: `2026-11-${String(day).padStart(2, "0")}T10:00:00.000Z`,
  procedures,
});

describe("buildManual (M4-R4)", () => {
  it("returns an empty manual for an empty history", () => {
    expect(buildManual([])).toEqual([]);
  });

  it("starts every procedure at version 1 with all its steps added, sorted by key", () => {
    const manual = buildManual([
      entry("r1", 20, proc("limpieza", ["Barrer", "Trapear"]), proc("apertura", ["Abrir"])),
    ]);
    expect(manual.map((m) => [m.key, m.version, m.status, m.changes, m.reviewId])).toEqual([
      ["apertura", 1, "new", { added: ["Abrir"], removed: [] }, "r1"],
      ["limpieza", 1, "new", { added: ["Barrer", "Trapear"], removed: [] }, "r1"],
    ]);
    expect(manual[0]!.updatedAt).toBe("2026-11-20T10:00:00.000Z");
    expect(manual[1]!.steps.map((s) => s.text)).toEqual(["Barrer", "Trapear"]);
  });

  it("keeps the version when the steps only differ in case, accents or spacing", () => {
    const [m] = buildManual([
      entry("r1", 20, proc("limpieza", ["Barrer el piso", "Trapear"])),
      entry("r2", 21, proc("limpieza", ["barrer  el  píso", "TRAPEAR"], 40)),
    ]);
    expect(m).toMatchObject({
      version: 1,
      status: "unchanged",
      changes: { added: [], removed: [] },
      reviewId: "r2",
      updatedAt: "2026-11-21T10:00:00.000Z",
      lineNo: 40,
    });
    expect(m!.steps.map((s) => s.text)).toEqual(["barrer  el  píso", "TRAPEAR"]);
  });

  it("bumps the version and lists added and removed steps when they change", () => {
    const [m] = buildManual([
      entry("r1", 20, proc("cierre-de-caja", ["Contar", "Anotar en el cuaderno"])),
      entry("r2", 21, proc("cierre-de-caja", ["Contar", "Anotar en la hoja", "Apagar"])),
      entry("r3", 22, proc("cierre-de-caja", ["Contar", "Anotar en la hoja", "Apagar"])),
      entry("r4", 23, proc("cierre-de-caja", ["Anotar en la hoja", "Contar", "Apagar"])),
    ]);
    expect(m).toMatchObject({ version: 3, status: "updated", reviewId: "r4" });
    expect(m!.changes).toEqual({ added: [], removed: [] });

    const [v2] = buildManual([
      entry("r1", 20, proc("cierre-de-caja", ["Contar", "Anotar en el cuaderno"])),
      entry("r2", 21, proc("cierre-de-caja", ["Contar", "Anotar en la hoja", "Apagar"])),
    ]);
    expect(v2).toMatchObject({ version: 2, status: "updated" });
    expect(v2!.changes).toEqual({
      added: ["Anotar en la hoja", "Apagar"],
      removed: ["Anotar en el cuaderno"],
    });
  });

  it("keeps procedures that a later review does not mention", () => {
    const manual = buildManual([
      entry("r1", 20, proc("apertura", ["Abrir"])),
      entry("r2", 21, proc("limpieza", ["Barrer"])),
    ]);
    expect(manual.map((m) => [m.key, m.reviewId, m.version])).toEqual([
      ["apertura", "r1", 1],
      ["limpieza", "r2", 1],
    ]);
  });
});
