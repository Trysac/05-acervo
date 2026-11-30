// Pre-push gate (protocol §3.4). Skips `make ci` when every pushed commit is already covered by a
// clean green run in its own `devlog/ci.jsonl` (see lib/ci-trust.mjs, ADR 0007); otherwise runs it.
// Git passes "<local ref> <local sha> <remote ref> <remote sha>" lines on stdin.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseLedger, verifiedBy } from "./lib/ci-trust.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const git = (...args) => spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
const changedFiles = (from, to) => {
  const r = git("diff", "--name-only", from, to);
  return r.status === 0 ? r.stdout.split("\n").filter(Boolean) : null;
};

const ZERO = /^0+$/;
const pushed = readFileSync(0, "utf8")
  .split("\n")
  .map((l) => l.trim().split(/\s+/)[1])
  .filter((sha) => sha && !ZERO.test(sha));

const uncovered = pushed.filter((sha) => {
  const ledger = git("show", `${sha}:devlog/ci.jsonl`);
  if (ledger.status !== 0) return true;
  const entry = verifiedBy(parseLedger(ledger.stdout), sha, changedFiles);
  if (entry) process.stdout.write(`pre-push: ${sha.slice(0, 7)} covered by ci run ${entry.at}\n`);
  return !entry;
});

if (uncovered.length === 0) process.exit(0);
process.stdout.write(`pre-push: running make ci for ${uncovered.map((s) => s.slice(0, 7))}\n`);
const r = spawnSync(process.env.MAKE || "make", ["ci"], {
  cwd: ROOT,
  stdio: "inherit",
  shell: process.platform === "win32",
});
process.exit(r.status ?? 1);
