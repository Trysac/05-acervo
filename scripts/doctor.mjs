// `make doctor`: checks that this machine can run `make ci` in local-lite mode. Read-only.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const rows = [];
const check = (name, ok, detail) => rows.push({ name, ok, detail });
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  return r.status === 0 ? (r.stdout || r.stderr).trim().split("\n")[0] : null;
};

const [maj, min] = process.versions.node.split(".").map(Number);
check("node >= 22.13", maj > 22 || (maj === 22 && min >= 13), process.versions.node);

const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
check(
  "package manager is npm (workspaces, package-lock.json)",
  existsSync(path.join(ROOT, "package-lock.json")) &&
    !existsSync(path.join(ROOT, "pnpm-lock.yaml")) &&
    !existsSync(path.join(ROOT, "yarn.lock")) &&
    Array.isArray(pkg.workspaces),
  run("npm", ["--version"]) ?? "npm not found",
);
check(
  "dependencies installed",
  existsSync(path.join(ROOT, "node_modules", "vitest")),
  "node_modules/vitest",
);

const mode = process.env.ACERVO_MODE;
check(
  "ACERVO_MODE unset or local-lite",
  mode === undefined || mode === "local-lite",
  mode ?? "unset (local-lite)",
);

const port = process.env.ACERVO_PORT;
check(
  "ACERVO_PORT in 10500-10599",
  port === undefined || (Number(port) >= 10500 && Number(port) <= 10599),
  port ?? "unset (10500)",
);

for (const [tool, args] of [
  ["git", ["--version"]],
  ["make", ["--version"]],
  ["gitleaks", ["version"]],
  ["semgrep", ["--version"]],
]) {
  const v = run(tool, args);
  check(`${tool} on PATH`, v !== null, v ?? "not found");
}

const hooks = run("git", ["config", "--local", "core.hooksPath"]);
check(
  "pre-push hook installed (make setup)",
  hooks === ".githooks",
  hooks ?? "core.hooksPath unset",
);

const tracked = run("git", ["ls-files", ".env", ".dev.vars"]);
check("no .env or .dev.vars tracked", !tracked, tracked || "none");

let failed = 0;
for (const r of rows) {
  if (!r.ok) failed++;
  process.stdout.write(`${r.ok ? "ok  " : "FAIL"}  ${r.name}  (${r.detail})\n`);
}
process.stdout.write(failed ? `doctor: ${failed} problem(s)\n` : "doctor: ready for make ci\n");
process.exit(failed ? 1 : 0);
