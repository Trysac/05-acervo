import { describe, expect, it } from "vitest";
import { parseLedger, verifiedBy } from "../lib/ci-trust.mjs";

const ok = { type: "ci", target: "ci", conclusion: "success", sha: "aaa1111", clean: true };
const diffs = {
  "aaa1111..aaa1111": [],
  "aaa1111..bbb2222": ["devlog/ci.jsonl"],
  "aaa1111..ccc3333": ["devlog/ci.jsonl", "packages/core/src/x.ts"],
};
const changed = (from, to) => diffs[`${from}..${to}`] ?? null;

describe("verifiedBy", () => {
  it("trusts a clean green ci run on the pushed commit", () => {
    expect(verifiedBy([ok], "aaa1111", changed)).toEqual(ok);
  });

  it("trusts a commit that only adds the ledger line on top of a green run", () => {
    expect(verifiedBy([ok], "bbb2222", changed)).toEqual(ok);
  });

  it("does not trust a commit that changes code after the run", () => {
    expect(verifiedBy([ok], "ccc3333", changed)).toBeNull();
  });

  it("ignores failed runs, other targets and runs on a dirty tree", () => {
    const ledger = [
      { ...ok, conclusion: "failure" },
      { ...ok, target: "eval" },
      { ...ok, clean: false },
      { ...ok, clean: undefined },
    ];
    expect(verifiedBy(ledger, "aaa1111", changed)).toBeNull();
  });

  it("does not trust a run whose commit git cannot diff", () => {
    expect(verifiedBy([{ ...ok, sha: "zzz9999" }], "bbb2222", changed)).toBeNull();
  });
});

describe("parseLedger", () => {
  it("reads one object per line and skips blank or broken lines", () => {
    const text = `${JSON.stringify(ok)}\n\nnot json\n${JSON.stringify({ ...ok, sha: "b" })}\n`;
    expect(parseLedger(text).map((l) => l.sha)).toEqual(["aaa1111", "b"]);
  });
});
