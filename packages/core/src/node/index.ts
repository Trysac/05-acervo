import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { Migration, SqlDatabase, SqlStatement, SqlValue } from "../sql";

/** SqlDatabase over `node:sqlite` (local dev and tests). Not for Workers. */
export function nodeSqlite(file = ":memory:"): SqlDatabase {
  const db = new DatabaseSync(file);
  const statement = (sql: string, values: SqlValue[]): SqlStatement => {
    const args = values as SQLInputValue[];
    return {
      bind: (...more) => statement(sql, [...values, ...more]),
      run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
      all: async <T>() => ({
        results: db
          .prepare(sql)
          .all(...args)
          .map((row) => ({ ...row }) as T),
      }),
      first: async <T>() => {
        const row = db.prepare(sql).get(...args);
        return row === undefined ? null : ({ ...row } as T);
      },
    };
  };
  return {
    prepare: (sql) => statement(sql, []),
    exec: async (sql) => {
      db.exec(sql);
    },
  };
}

const MIGRATION_FILE = /^\d{4}-[a-z0-9-]+\.sql$/;

/** `NNNN-*.sql` files in `dir`, in name order. */
export function readMigrations(dir: string | URL): Migration[] {
  const root = typeof dir === "string" ? dir : fileURLToPath(dir);
  return readdirSync(root)
    .filter((f) => MIGRATION_FILE.test(f))
    .sort()
    .map((f) => ({
      id: f.slice(0, -".sql".length),
      sql: readFileSync(path.join(root, f), "utf8"),
    }));
}

/** Repo-root `migrations/` directory. */
export const MIGRATIONS_DIR = new URL("../../../../migrations/", import.meta.url);
