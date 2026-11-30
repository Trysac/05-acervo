import { describe, expect, it } from "vitest";
import { migrate } from "@acervo/core";
import { MIGRATIONS_DIR, nodeSqlite, readMigrations } from "@acervo/core/node";
import worker, { type Env } from "../worker";

const DIRECTORY = JSON.stringify({ users: {}, tenants: {} });

async function env(overrides: Partial<Env> = {}): Promise<Env> {
  const db = nodeSqlite();
  await migrate(db, readMigrations(MIGRATIONS_DIR));
  return { DB: db, ACERVO_MODE: "local-lite", ACERVO_FAKE_DIRECTORY: DIRECTORY, ...overrides };
}

const health = (host: string) => new Request(`http://${host}/v1/health`);

describe("worker entry (S-5)", () => {
  it("serves local-lite with a fake directory on a loopback host", async () => {
    for (const host of ["127.0.0.1:8787", "localhost:8787", "[::1]:8787"]) {
      expect((await worker.fetch(health(host), await env())).status).toBe(200);
    }
  });

  it("refuses fake tokens on a non-loopback host", async () => {
    const res = await worker.fetch(health("acervo.example.workers.dev"), await env());
    expect(res.status).toBe(503);
  });

  it("refuses without local-lite or without a directory", async () => {
    expect(
      (await worker.fetch(health("127.0.0.1"), await env({ ACERVO_MODE: "prod" }))).status,
    ).toBe(503);
    const noDir = await env();
    delete noDir.ACERVO_FAKE_DIRECTORY;
    expect((await worker.fetch(health("127.0.0.1"), noDir)).status).toBe(503);
  });
});
