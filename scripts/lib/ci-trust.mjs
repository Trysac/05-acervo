// Decides whether a pushed commit is already covered by a green `make ci` run in the ledger.
// A commit is covered when a clean, successful `ci` run exists on it, or on an ancestor whose
// only difference is `devlog/ci.jsonl` (the commit that records that run). ADR 0007.
const LEDGER_PATH = "devlog/ci.jsonl";

/** Parses `devlog/ci.jsonl`, skipping blank or malformed lines. */
export function parseLedger(text) {
  const out = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // A broken line never makes a push trusted; skip it.
    }
  }
  return out;
}

/**
 * Returns the ledger entry that covers `sha`, or null.
 * `changedFiles(from, to)` lists the paths that differ between two commits, or null if unknown.
 */
export function verifiedBy(ledger, sha, changedFiles) {
  for (const entry of [...ledger].reverse()) {
    if (entry.type !== "ci" || entry.target !== "ci") continue;
    if (entry.conclusion !== "success" || entry.clean !== true) continue;
    const files = changedFiles(entry.sha, sha);
    if (files && files.every((f) => f === LEDGER_PATH)) return entry;
  }
  return null;
}
