import type { Migration, SqlDatabase } from "../sql";

/** SqlDatabase over `node:sqlite` (local dev and tests). Not for Workers. */
export function nodeSqlite(_path = ":memory:"): SqlDatabase {
  throw new Error("not implemented");
}

/** `NNNN-*.sql` files in `dir`, in name order. */
export function readMigrations(_dir: string | URL): Migration[] {
  throw new Error("not implemented");
}

/** Repo-root `migrations/` directory. */
export const MIGRATIONS_DIR = new URL("../../../../migrations/", import.meta.url);
