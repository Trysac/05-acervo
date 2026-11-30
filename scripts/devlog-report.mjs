// Aggregates devlog/*.jsonl into docs/development-report.md with SVG charts under
// docs/img/devlog/ (protocol §4.3). Usage: node scripts/devlog-report.mjs (or `make report`).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseLedger } from "./lib/ci-trust.mjs";
import { aggregate, charts, parseAdr, parseTaskTable, renderReport } from "./lib/devlog-report.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (...p) => {
  const f = path.join(ROOT, ...p);
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};
const jsonl = (name) => parseLedger(read("devlog", name));
const mdFiles = (...dir) => {
  const d = path.join(ROOT, ...dir);
  return existsSync(d)
    ? readdirSync(d)
        .filter((f) => f.endsWith(".md"))
        .sort()
    : [];
};

const stats = aggregate({
  sessions: jsonl("sessions.jsonl"),
  errors: jsonl("errors.jsonl"),
  phases: jsonl("phases.jsonl"),
  ci: jsonl("ci.jsonl"),
  adrs: mdFiles("docs", "adr").map((f) => parseAdr(read("docs", "adr", f), f)),
  tasks: mdFiles("odd", "tasks").flatMap((f) =>
    parseTaskTable(read("odd", "tasks", f), `odd/tasks/${f}`),
  ),
});

const imgDir = path.join(ROOT, "docs", "img", "devlog");
mkdirSync(imgDir, { recursive: true });
for (const [name, svg] of Object.entries(charts(stats)))
  writeFileSync(path.join(imgDir, name), svg, "utf8");
writeFileSync(
  path.join(ROOT, "docs", "development-report.md"),
  renderReport(stats, { imgDir: "img/devlog", retro: read("devlog", "retro.md") }),
  "utf8",
);
process.stdout.write("report: docs/development-report.md, docs/img/devlog/*.svg\n");
