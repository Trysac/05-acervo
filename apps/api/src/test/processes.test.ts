import { beforeEach, describe, expect, it } from "vitest";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import {
  CATALOGS,
  FakeAuth,
  MemoryMeter,
  MemoryReminderRepository,
  MemoryReviewRepository,
  migrate,
} from "@acervo/core";
import { MIGRATIONS_DIR, nodeSqlite, readMigrations } from "@acervo/core/node";
import { DemoLlm, evalRecordings } from "@acervo/module-operations";
import { rulesEngine } from "@acervo/module-questions";
import cobranza from "../../../../packages/module-sales/evals/cobranza-labelled.json";
import compras from "../../../../packages/module-purchasing/evals/compras-labelled.json";
import procesos from "../../../../packages/module-processes/evals/procesos-labelled.json";
import openapi from "../../../../contracts/openapi.json";
import { fakeAuth, sqlDeps } from "../deps";
import { handle, type ApiDeps, type FullApiDeps } from "../index";

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ ...openapi, $id: "openapi" });

function expectSchema(name: string, body: unknown): void {
  const validate = ajv.getSchema(`openapi#/components/schemas/${name}`);
  if (!validate) throw new Error(`schema ${name} missing`);
  const ok = validate(body);
  expect(validate.errors ?? [], `${name}: ${JSON.stringify(validate.errors)}`).toEqual([]);
  expect(ok).toBe(true);
}

const NOW = new Date("2026-11-30T15:00:00.000Z");
const BASE = "http://127.0.0.1:10500";
const PROCESSES = "/v1/processes/reviews";
const MANUAL = "/v1/processes/manual";
const SALES = "/v1/sales/reviews";
const PURCHASING = "/v1/purchasing/reviews";
const body = { chatText: procesos.chat };
const salesBody = { chatText: cobranza.chat, ledgerCsv: cobranza.ledger, today: cobranza.today };
const purchasingBody = { inventoryCsv: compras.inventory, salesCsv: compras.sales };
const limpieza = (...steps: string[]) => ({
  chatText:
    [
      "26/11/2026, 9:00 - Rosa: Procedimiento: limpieza",
      ...steps.map((s, i) => `${i + 1}. ${s}`),
    ].join("\n") + "\n",
});
const USERS = {
  "tok-a": { userId: "u-a", tenantId: "t-a" },
  "tok-b": { userId: "u-b", tenantId: "t-b" },
};
const TENANTS = {
  "t-a": { id: "t-a", plan: "free" as const, locale: "es" as const },
  "t-b": { id: "t-b", plan: "pro" as const, locale: "en" as const },
};

let deps: ApiDeps;
let full: FullApiDeps;
let ids = 0;

beforeEach(async () => {
  ids = 0;
  const reviews = new MemoryReviewRepository();
  const now = () => NOW;
  const newId = () => `r${++ids}`;
  full = {
    auth: new FakeAuth(USERS, TENANTS),
    operations: {
      llm: new DemoLlm(await evalRecordings()),
      llmProvider: "demo",
      reviews,
      meter: new MemoryMeter(),
      now,
      newId,
    },
    sales: { reviews, reminders: new MemoryReminderRepository(), now, newId },
    purchasing: { reviews, now, newId },
    processes: { reviews, now, newId },
    questions: { engine: rulesEngine, reviews, meter: new MemoryMeter(), now, newId },
    onboarding: { reviews, now, newId },
  };
  deps = full;
});

function call(
  method: string,
  path: string,
  opts: { token?: string; json?: unknown; raw?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.token) headers["authorization"] = `Bearer ${opts.token}`;
  let payload: string | undefined;
  if (opts.json !== undefined || opts.raw !== undefined) {
    headers["content-type"] = "application/json";
    payload = opts.raw ?? JSON.stringify(opts.json);
  }
  return handle(new Request(BASE + path, { method, headers, body: payload ?? null }), deps);
}

async function expectError(
  res: Response,
  status: number,
  code: string,
  locale: "en" | "es",
): Promise<void> {
  expect(res.status).toBe(status);
  const b = await res.json();
  expectSchema("Error", b);
  expect(b.error.code).toBe(code);
  expect(b.error.message).toBe(
    (CATALOGS[locale] as Record<string, string>)[code]?.replace("{limit}", "5"),
  );
}

describe("processes reviews (M4-R6)", () => {
  it("creates a review for the session tenant and ignores tenantId in body and query", async () => {
    const res = await call("POST", `${PROCESSES}?tenantId=t-b`, {
      token: "tok-a",
      json: { ...body, tenantId: "t-b" },
    });
    expect(res.status).toBe(201);
    const r = await res.json();
    expectSchema("ProcessesReview", r);
    expect(r).toMatchObject({ id: "r1", module: "processes", source: "live", costUsd: 0 });
    expect(r.counts).toEqual({ procedures: 3, steps: 11, new: 3, updated: 0, untranscribed: 1 });
    expect(r).not.toHaveProperty("tenantId");
    expect(await full.processes.reviews.get("t-b", "r1")).toBeNull();
    expect(await full.processes.reviews.get("t-a", "r1")).not.toBeNull();
  });

  it("lists, gets and deletes only the session tenant's processes reviews", async () => {
    await call("POST", PROCESSES, { token: "tok-a", json: body });
    const list = await (await call("GET", PROCESSES, { token: "tok-a" })).json();
    expectSchema("ReviewList", list);
    expect(list.items.map((i: { id: string; module: string }) => [i.id, i.module])).toEqual([
      ["r1", "processes"],
    ]);
    expect((await (await call("GET", PROCESSES, { token: "tok-b" })).json()).items).toEqual([]);

    const got = await call("GET", `${PROCESSES}/r1`, { token: "tok-a" });
    expect(got.status).toBe(200);
    expectSchema("ProcessesReview", await got.json());
    for (const method of ["GET", "DELETE"]) {
      await expectError(
        await call(method, `${PROCESSES}/r1`, { token: "tok-b" }),
        404,
        "review.not_found",
        "en",
      );
    }
    expect((await call("DELETE", `${PROCESSES}/r1`, { token: "tok-a" })).status).toBe(204);
    await expectError(
      await call("GET", `${PROCESSES}/r1`, { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
  });

  it.each([
    ["non-JSON body", { raw: "{not json" }],
    ["missing chatText", { json: {} }],
    ["empty chatText", { json: { chatText: "" } }],
    ["malformed chat", { json: { chatText: "hola" } }],
  ])("%s → 400 input.invalid", async (_name, opts) => {
    await expectError(
      await call("POST", PROCESSES, { token: "tok-b", ...opts }),
      400,
      "input.invalid",
      "en",
    );
  });

  it("wrong method → 404 route.not_found", async () => {
    for (const [method, path] of [
      ["PUT", PROCESSES],
      ["POST", `${PROCESSES}/r1`],
      ["POST", MANUAL],
      ["DELETE", MANUAL],
    ]) {
      await expectError(
        await call(method!, path!, { token: "tok-a" }),
        404,
        "route.not_found",
        "es",
      );
    }
  });

  it("requires a session", async () => {
    await expectError(await call("GET", PROCESSES), 401, "auth.required", "es");
    await expectError(await call("GET", MANUAL), 401, "auth.required", "es");
  });

  it("a deployment without module 4 answers route.not_found", async () => {
    const { processes: _p, ...rest } = full;
    deps = rest;
    for (const [method, path] of [
      ["POST", PROCESSES],
      ["GET", MANUAL],
    ]) {
      await expectError(
        await call(method!, path!, {
          token: "tok-a",
          ...(method === "POST" ? { json: body } : {}),
        }),
        404,
        "route.not_found",
        "es",
      );
    }
  });
});

describe("the living manual (M4-R4, R6)", () => {
  it("serves the session tenant's latest versions and never another tenant's", async () => {
    await call("POST", PROCESSES, { token: "tok-a", json: limpieza("Barrer", "Trapear") });
    await call("POST", PROCESSES, { token: "tok-b", json: body });
    const second = await (
      await call("POST", PROCESSES, {
        token: "tok-a",
        json: limpieza("Barrer", "Trapear con lejía"),
      })
    ).json();
    expect(second.findings.procedures[0]).toMatchObject({ version: 2, status: "updated" });

    const res = await call("GET", `${MANUAL}?tenantId=t-b`, { token: "tok-a" });
    expect(res.status).toBe(200);
    const manual = await res.json();
    expectSchema("Manual", manual);
    expect(manual.items.map((e: { key: string; version: number }) => [e.key, e.version])).toEqual([
      ["limpieza", 2],
    ]);
    const other = await (await call("GET", MANUAL, { token: "tok-b" })).json();
    expectSchema("Manual", other);
    expect(other.items.map((e: { key: string }) => e.key)).toEqual([
      "cierre-de-caja",
      "limpieza",
      "recibir-mercaderia",
    ]);
  });

  it("drops a deleted review's version", async () => {
    await call("POST", PROCESSES, { token: "tok-a", json: limpieza("Barrer") });
    await call("POST", PROCESSES, { token: "tok-a", json: limpieza("Barrer", "Trapear") });
    await call("DELETE", `${PROCESSES}/r2`, { token: "tok-a" });
    const manual = await (await call("GET", MANUAL, { token: "tok-a" })).json();
    expect(manual.items).toHaveLength(1);
    expect(manual.items[0]).toMatchObject({ version: 1, reviewId: "r1" });
  });

  it("reading the manual is free even when the quota is spent", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await call("POST", PROCESSES, { token: "tok-a", json: body })).status).toBe(201);
    }
    for (let i = 0; i < 10; i++) {
      expect((await call("GET", MANUAL, { token: "tok-a" })).status).toBe(200);
    }
  });
});

describe("modules do not see each other's reviews (M4-R6)", () => {
  it("sales and purchasing ids answer 404 under processes, and the other way round", async () => {
    const idOf = async (path: string, json: unknown): Promise<string> =>
      (await (await call("POST", path, { token: "tok-a", json })).json()).id;
    const salesId = await idOf(SALES, salesBody);
    const purchasingId = await idOf(PURCHASING, purchasingBody);
    const own = await idOf(PROCESSES, body);

    const mine = await (await call("GET", PROCESSES, { token: "tok-a" })).json();
    expect(mine.items.map((i: { id: string }) => i.id)).toEqual([own]);
    for (const id of [salesId, purchasingId]) {
      await expectError(
        await call("GET", `${PROCESSES}/${id}`, { token: "tok-a" }),
        404,
        "review.not_found",
        "es",
      );
    }
    for (const base of [SALES, PURCHASING]) {
      await expectError(
        await call("DELETE", `${base}/${own}`, { token: "tok-a" }),
        404,
        "review.not_found",
        "es",
      );
    }
  });
});

describe("shared daily plan limit (M4-R7)", () => {
  it("sales, purchasing and processes reviews draw from one quota", async () => {
    const posts: Array<[string, unknown]> = [
      [SALES, salesBody],
      [PURCHASING, purchasingBody],
      [PROCESSES, body],
      [PROCESSES, body],
      [SALES, salesBody],
    ];
    for (const [path, json] of posts) {
      expect((await call("POST", path, { token: "tok-a", json })).status).toBe(201);
    }
    await expectError(
      await call("POST", PROCESSES, { token: "tok-a", json: body }),
      402,
      "plan.limit_reached",
      "es",
    );
  });
});

describe("sqlDeps wires module 4 over node:sqlite", () => {
  it("creates, isolates, serves the manual and deletes a processes review", async () => {
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    let n = 0;
    deps = await sqlDeps({
      db,
      auth: fakeAuth({ users: USERS, tenants: TENANTS }),
      now: () => NOW,
      newId: () => `q${++n}`,
    });
    const res = await call("POST", PROCESSES, { token: "tok-a", json: body });
    expect(res.status).toBe(201);
    expectSchema("ProcessesReview", await res.json());
    const manual = await (await call("GET", MANUAL, { token: "tok-a" })).json();
    expectSchema("Manual", manual);
    expect(manual.items).toHaveLength(3);
    expect((await (await call("GET", MANUAL, { token: "tok-b" })).json()).items).toEqual([]);
    await expectError(
      await call("DELETE", `${PROCESSES}/q1`, { token: "tok-b" }),
      404,
      "review.not_found",
      "en",
    );
    expect((await call("DELETE", `${PROCESSES}/q1`, { token: "tok-a" })).status).toBe(204);
    expect((await (await call("GET", MANUAL, { token: "tok-a" })).json()).items).toEqual([]);
  });
});
