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
export async function migrate(db: SqlDatabase, migrations: Migration[]): Promise<string[]> {
  await db.exec(
    "CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const done = new Set(
    (await db.prepare("SELECT id FROM _migrations").all<{ id: string }>()).results.map((r) => r.id),
  );
  const applied: string[] = [];
  for (const m of [...migrations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (done.has(m.id)) continue;
    await db.exec(m.sql);
    await db
      .prepare("INSERT INTO _migrations (id, applied_at) VALUES (?, ?)")
      .bind(m.id, new Date().toISOString())
      .run();
    applied.push(m.id);
  }
  return applied;
}
