import { describe, expect, it } from "vitest";
import {
  aggregate,
  barChart,
  charts,
  columnChart,
  countBy,
  parseAdr,
  parseTaskTable,
  renderReport,
} from "../lib/devlog-report.mjs";

const session = (id, over = {}) => ({
  type: "session",
  id,
  minutes: 30,
  token_source: "ccusage",
  cost_basis: "api-equivalent",
  tokens: { input: 10, output: 20, cache_creation: 30, cache_read: 40 },
  cost_usd: 1.25,
  coverage_pct: 90,
  ...over,
});
const error = (id, over = {}) => ({
  type: "error",
  id,
  category: "test",
  detected_by: "unit-test",
  minutes_to_fix: 10,
  prevented_by: "none",
  recurrence_of: null,
  ...over,
});
const run = (sha, conclusion, tests = null, target = "ci") => ({
  type: "ci",
  at: `2026-11-29T23:00:00-05:00`,
  sha,
  target,
  conclusion,
  tests_total: tests,
});
const TASKS_MD = [
  "| ID  | Task | Specs | Route  | Status | Commit |",
  "| --- | ---- | ----- | ------ | ------ | ------ |",
  "| T1  | Build | S1 | inline | done | abc1234 |",
  "| T2  | Gemini key | S3 | miguel | needs-miguel (clave) | |",
  "| T3  | DNS | S5 | miguel | done | def5678 |",
].join("\n");

const input = () => ({
  sessions: [
    session("S001"),
    session("S002", { token_source: "unavailable", tokens: undefined, cost_usd: undefined }),
  ],
  errors: [
    error("E1"),
    error("E2", { category: "ci", detected_by: "ci", minutes_to_fix: 20 }),
    error("E3", { recurrence_of: "E1", prevented_by: "make doctor" }),
    error("E4", { minutes_to_fix: undefined, prevented_by: "make doctor" }),
  ],
  phases: [
    {
      type: "phase",
      phase: "F2",
      block: "M1",
      minutes: 90,
      sessions: 2,
      tokens_total: 100,
      cost_usd: 1.25,
      errors: 4,
      tests_total: 238,
      coverage_pct: 92.11,
      exit_criteria: "met",
    },
  ],
  ci: [
    run("aaa", "failure"),
    run("aaa", "success", 238),
    run("bbb", "success", 240),
    run("bbb", "success", 240, "eval"),
    run("ccc", "failure"),
  ],
  adrs: [
    parseAdr("# ADR-0002: Second\n", "0002-b.md"),
    parseAdr("# ADR-0001: First\n", "0001-a.md"),
  ],
  tasks: parseTaskTable(TASKS_MD, "odd/tasks/m1.md"),
});

describe("parsers", () => {
  it("countBy sorts by count, then key, and buckets missing keys as unknown", () => {
    expect(countBy([{ k: "b" }, { k: "a" }, { k: "b" }, {}], "k")).toEqual([
      ["b", 2],
      ["a", 1],
      ["unknown", 1],
    ]);
  });

  it("parseTaskTable reads task rows only", () => {
    const rows = parseTaskTable(TASKS_MD, "f.md");
    expect(rows.map((r) => r.id)).toEqual(["T1", "T2", "T3"]);
    expect(rows[1]).toEqual({
      file: "f.md",
      id: "T2",
      task: "Gemini key",
      specs: "S3",
      route: "miguel",
      status: "needs-miguel (clave)",
      commit: null,
    });
  });

  it("parseAdr takes the id from the file and the title from the heading", () => {
    expect(parseAdr("intro\n# ADR-0007: Commit the ledger\n", "0007-x.md")).toEqual({
      id: "0007",
      title: "Commit the ledger",
      file: "0007-x.md",
    });
  });
});

describe("aggregate", () => {
  const stats = aggregate(input());

  it("sums hours, tokens and cost over measured sessions only", () => {
    expect(stats.totals).toMatchObject({
      hours: 1,
      sessions: 2,
      tokens: { input: 10, output: 20, cache_creation: 30, cache_read: 40 },
      tokensTotal: 100,
      costUsd: 1.25,
      costBasis: "api-equivalent",
      unmeasuredSessions: 1,
      errors: 4,
      ciRuns: 5,
    });
  });

  it("groups errors and computes mean fix time and recurrence", () => {
    expect(stats.errorsByCategory).toEqual([
      ["test", 3],
      ["ci", 1],
    ]);
    expect(stats.errorsByDetector).toEqual([
      ["unit-test", 3],
      ["ci", 1],
    ]);
    expect(stats.meanMinutesToFix).toBe(13.3);
    expect(stats.recurrenceRate).toBe(0.25);
    expect(stats.preventedBy).toEqual([["make doctor", 2]]);
  });

  it("green at the first run counts the first run per commit and target", () => {
    // aaa:ci failure, bbb:ci success, bbb:eval success, ccc:ci failure
    expect(stats.firstTimeGreen).toBe(0.5);
    expect(stats.firstTimeGreenRuns).toBe(4);
    expect(stats.ciTests.map((c) => c.value)).toEqual([238, 240, 240]);
  });

  it("lists ADRs in order and splits needs-miguel into open and closed", () => {
    expect(stats.adrs.map((a) => a.id)).toEqual(["0001", "0002"]);
    expect(stats.needsMiguelOpen.map((t) => t.id)).toEqual(["T2"]);
    expect(stats.needsMiguelClosed.map((t) => t.id)).toEqual(["T3"]);
  });

  it("handles an empty devlog without dividing by zero", () => {
    const empty = aggregate({ sessions: [], errors: [], phases: [], ci: [], adrs: [], tasks: [] });
    expect(empty.meanMinutesToFix).toBeNull();
    expect(empty.recurrenceRate).toBeNull();
    expect(empty.firstTimeGreen).toBeNull();
    expect(renderReport(empty, { imgDir: "img" })).toContain("_none_");
  });
});

describe("charts", () => {
  it("barChart draws one bar per item and escapes labels", () => {
    const svg = barChart("A & B", [
      ["<x>", 3],
      ["y", 1],
    ]);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.match(/class="b"/g)).toHaveLength(2);
    expect(svg).toContain("A &amp; B");
    expect(svg).toContain("&lt;x&gt;");
    expect(svg).not.toContain("<x>");
    expect(svg).toContain("prefers-color-scheme:dark");
  });

  it("columnChart draws one column per item, tallest at full height", () => {
    const svg = columnChart("Tests", [
      { label: "aaa", value: 100 },
      { label: "bbb", value: 200 },
    ]);
    expect(svg.match(/class="b"/g)).toHaveLength(2);
    expect(svg).toContain('height="176"');
  });

  it("charts renders the four report charts deterministically", () => {
    const stats = aggregate(input());
    expect(Object.keys(charts(stats))).toEqual([
      "errors-by-category.svg",
      "errors-by-detector.svg",
      "tests-per-ci-run.svg",
      "coverage-per-session.svg",
    ]);
    expect(charts(stats)).toEqual(charts(aggregate(input())));
  });
});

describe("renderReport", () => {
  const md = renderReport(aggregate(input()), { imgDir: "img/devlog", retro: "- Worked: TDD.\n" });

  it("has every section the protocol asks for", () => {
    for (const h of [
      "## Totals",
      "## Per phase",
      "## Errors",
      "## Tests and coverage",
      "## Decisions (ADRs)",
      "## Needs Miguel",
      "## What worked and what we would improve",
    ])
      expect(md).toContain(h);
  });

  it("links the charts, the ADRs and includes the retro text", () => {
    expect(md).toContain("![Errors by category](img/devlog/errors-by-category.svg)");
    expect(md).toContain("- [0001](adr/0001-a.md) First");
    expect(md).toContain("- Worked: TDD.");
    expect(md).toContain("Open: 1. Closed: 1.");
    expect(md).toContain("| Green at the first run (per commit and target) | 50 % of 4 |");
    expect(md).toContain("- make doctor (2)");
  });

  it("asks for devlog/retro.md when there is no retro", () => {
    expect(renderReport(aggregate(input()), { imgDir: "img" })).toContain("devlog/retro.md");
  });
});
