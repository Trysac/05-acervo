// E014/E016/E021/E022: a `\n` escape edited through a shell heredoc became a real newline,
// splitting a string literal across lines. Fail lint on any source line that ends inside an
// opening double quote, e.g. `join("` or `+ "`.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const SPLIT = /(\(|\+\s)"$/;
const files = execFileSync("git", ["ls-files", "*.ts", "*.mjs"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);
const hits = [];
for (const file of files) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (SPLIT.test(line.trimEnd())) hits.push(`${file}:${i + 1}: ${line.trim()}`);
    });
}
if (hits.length > 0) {
  console.error("String literal split by a real newline (use the Edit tool for escapes):");
  for (const h of hits) console.error(`  ${h}`);
  process.exit(1);
}
