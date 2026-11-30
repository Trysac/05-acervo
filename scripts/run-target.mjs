// Runs the steps of a local validation target in order and appends one `devlog.v1` line to
// `devlog/ci.jsonl` (protocol §3.4, §4). Usage: node scripts/run-target.mjs <target> <step>...
// Each step is a Makefile target run as `make -s <step>`; the first failure stops the run.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const LEDGER = path.join(ROOT, "devlog", "ci.jsonl");
const VITEST_JSON = path.join(ROOT, ".build", "vitest.json");
const TARGETS = new Set(["ci", "e2e", "eval", "load"]);

const [target, ...steps] = process.argv.slice(2);
if (!TARGETS.has(target) || steps.length === 0) {
  process.stderr.write("usage: run-target.mjs <ci|e2e|eval|load> <step>...\n");
  process.exit(2);
}

const git = (...args) =>
  spawnSync("git", args, { cwd: ROOT, encoding: "utf8" }).stdout?.trim() || null;

/** ISO 8601 with the local offset, e.g. 2026-11-29T23:40:00-05:00. */
function localIso(d) {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const pad = (n) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  const local = new Date(d.getTime() + off * 60_000).toISOString().slice(0, 19);
  return `${local}${sign}${pad(off / 60)}:${pad(off % 60)}`;
}

// Clean = nothing uncommitted except the ledger itself, so the run tested exactly HEAD (ADR 0007).
const status = spawnSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" });
const clean =
  status.status === 0 &&
  status.stdout
    .split("\n")
    .filter(Boolean)
    .every((l) => l.slice(3) === "devlog/ci.jsonl");

const started = new Date();
rmSync(VITEST_JSON, { force: true });
const make = process.env.MAKE || "make";
let failedStep = null;
for (const step of steps) {
  process.stdout.write(`\n== ${target}: ${step}\n`);
  const r = spawnSync(make, ["-s", "--no-print-directory", step], {
    cwd: ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (r.status !== 0) {
    failedStep = step;
    break;
  }
}

let testsTotal = null;
let testsFailed = null;
if (existsSync(VITEST_JSON)) {
  const v = JSON.parse(readFileSync(VITEST_JSON, "utf8"));
  testsTotal = v.numTotalTests ?? null;
  testsFailed = v.numFailedTests ?? null;
}

const line = {
  type: "ci",
  at: localIso(started),
  branch: git("rev-parse", "--abbrev-ref", "HEAD"),
  sha: git("rev-parse", "--short", "HEAD"),
  target,
  conclusion: failedStep ? "failure" : "success",
  minutes: Math.round(((Date.now() - started.getTime()) / 60_000) * 100) / 100,
  failed_step: failedStep,
  tests_total: testsTotal,
  tests_failed: testsFailed,
  clean,
};
appendFileSync(LEDGER, JSON.stringify(line) + "\n", "utf8");
process.stdout.write(
  `\n== ${target}: ${line.conclusion} in ${line.minutes} min` +
    (failedStep ? ` (failed at ${failedStep})` : "") +
    ` -> devlog/ci.jsonl\n`,
);
process.exit(failedStep ? 1 : 0);
