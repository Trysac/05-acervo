import { describe, expect, it } from "vitest";
import { migrate } from "@acervo/core";
import { MIGRATIONS_DIR, nodeSqlite, readMigrations } from "@acervo/core/node";
import andina from "../../../../packages/engine/evals/cases/andina-seed.json";
import { handle } from "../handler";
import { fakeAuth, sqlDeps } from "../deps";

describe("sqlDeps over node:sqlite", () => {
  it("creates, lists and isolates reviews end to end through the handler", async () => {
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    let n = 0;
    const deps = await sqlDeps({
      db,
      auth: fakeAuth({
        users: {
          "tok-a": { userId: "u-a", tenantId: "t-a" },
          "tok-b": { userId: "u-b", tenantId: "t-b" },
        },
        tenants: {
          "t-a": { id: "t-a", plan: "free", locale: "es" },
          "t-b": { id: "t-b", plan: "pro", locale: "en" },
        },
      }),
      now: () => new Date("2026-11-29T15:00:00.000Z"),
      newId: () => `s${++n}`,
    });
    const post = await handle(
      new Request("http://127.0.0.1:10500/v1/operations/reviews", {
        method: "POST",
        headers: { authorization: "Bearer tok-a", "content-type": "application/json" },
        body: JSON.stringify({
          chatText: andina.chat,
          sheetCsv: andina.sheet,
          today: "2026-11-29",
        }),
      }),
      deps,
    );
    expect(post.status).toBe(201);
    const created = await post.json();
    expect(created.source).toBe("live");
    expect(created.costUsd).toBeGreaterThan(0);

    const list = async (token: string) => {
      const res = await handle(
        new Request("http://127.0.0.1:10500/v1/operations/reviews", {
          headers: { authorization: `Bearer ${token}` },
        }),
        deps,
      );
      return (await res.json()) as { items: { id: string }[] };
    };
    expect((await list("tok-a")).items.map((i) => i.id)).toEqual(["s1"]);
    expect((await list("tok-b")).items).toEqual([]);
    expect(await deps.operations.meter.spentSince("t-a", "2026-11-29T00:00:00.000Z")).toBe(
      created.costUsd,
    );
    expect(await deps.operations.meter.spentSince("t-b", "2026-11-29T00:00:00.000Z")).toBe(0);
  });
});
