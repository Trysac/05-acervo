import { readFileSync } from "node:fs";
import { migrate } from "@acervo/core";
import { MIGRATIONS_DIR, nodeSqlite, readMigrations } from "@acervo/core/node";
import { fakeAuth, sqlDeps, type FakeDirectory } from "./deps";
import { HOST, PORT_MIN, serve } from "./server";

/** `make serve`: local-lite API over SQLite with the demo LLM. */
async function main(): Promise<void> {
  const port = Number(process.env["ACERVO_PORT"] ?? PORT_MIN);
  const dbFile = process.env["ACERVO_DB"] ?? ":memory:";
  const dirFile = process.env["ACERVO_TENANTS"] ?? "packs/distribuidora/tenants.json";
  const directory = JSON.parse(readFileSync(dirFile, "utf8")) as FakeDirectory;
  const db = nodeSqlite(dbFile);
  await migrate(db, readMigrations(MIGRATIONS_DIR));
  serve(await sqlDeps({ db, auth: fakeAuth(directory) }), port);
  process.stdout.write(`acervo api on http://${HOST}:${port}\n`);
}

void main();
