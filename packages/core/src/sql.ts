/** ADR 0004: the subset of Cloudflare D1 that Acervo uses, so D1 and node:sqlite share adapters. */
export interface SqlStatement {
  bind(...values: SqlValue[]): SqlStatement;
  run(): Promise<{ meta: { changes: number } }>;
  all<T = Record<string, SqlValue>>(): Promise<{ results: T[] }>;
  first<T = Record<string, SqlValue>>(): Promise<T | null>;
}

export type SqlValue = string | number | null;

export interface SqlDatabase {
  prepare(sql: string): SqlStatement;
  exec(sql: string): Promise<unknown>;
}

export interface Migration {
  id: string;
  sql: string;
}

/** Applies migrations not yet in `_migrations`, in id order. Forward-only. Returns the ids applied. */
export async function migrate(_db: SqlDatabase, _migrations: Migration[]): Promise<string[]> {
  throw new Error("not implemented");
}
