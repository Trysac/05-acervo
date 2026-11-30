import { describe, expect, it } from "vitest";
import { migrate } from "../index";
import { MIGRATIONS_DIR, nodeSqlite, readMigrations } from "../node";

describe("migrate (ADR 0004)", () => {
  it("reads NNNN-*.sql files in order", () => {
    const ms = readMigrations(MIGRATIONS_DIR);
    expect(ms.length).toBeGreaterThan(0);
    expect(ms.map((m) => m.id)).toEqual([...ms.map((m) => m.id)].sort());
    for (const m of ms) expect(m.id).toMatch(/^\d{4}-[a-z0-9-]+$/);
  });

  it("applies each migration once and records it", async () => {
    const db = nodeSqlite();
    const ms = readMigrations(MIGRATIONS_DIR);
    expect(await migrate(db, ms)).toEqual(ms.map((m) => m.id));
    expect(await migrate(db, ms)).toEqual([]);
    const rows = await db.prepare("SELECT id FROM _migrations ORDER BY id").all<{ id: string }>();
    expect(rows.results.map((r) => r.id)).toEqual(ms.map((m) => m.id));
  });

  it("applies only the new ones when a later migration is added", async () => {
    const db = nodeSqlite();
    await migrate(db, [{ id: "0001-a", sql: "CREATE TABLE a (x TEXT);" }]);
    expect(
      await migrate(db, [
        { id: "0001-a", sql: "CREATE TABLE a (x TEXT);" },
        { id: "0002-b", sql: "CREATE TABLE b (y TEXT);" },
      ]),
    ).toEqual(["0002-b"]);
  });

  it("binds values and reports changes", async () => {
    const db = nodeSqlite();
    await db.exec("CREATE TABLE k (id TEXT PRIMARY KEY, n INTEGER)");
    const res = await db.prepare("INSERT INTO k (id, n) VALUES (?, ?)").bind("a", 1).run();
    expect(res.meta.changes).toBe(1);
    expect(
      await db.prepare("SELECT n FROM k WHERE id = ?").bind("a").first<{ n: number }>(),
    ).toEqual({ n: 1 });
    expect(await db.prepare("SELECT n FROM k WHERE id = ?").bind("zz").first()).toBeNull();
  });
});
