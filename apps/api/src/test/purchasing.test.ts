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
import andina from "../../../../packages/engine/evals/cases/andina-seed.json";
import cobranza from "../../../../packages/module-sales/evals/cobranza-labelled.json";
import compras from "../../../../packages/module-purchasing/evals/compras-labelled.json";
import openapi from "../../../../contracts/openapi.json";
import { fakeAuth, sqlDeps } from "../deps";
import { handle, type ApiDeps, type PurchasingApiDeps } from "../index";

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
const PURCHASING = "/v1/purchasing/reviews";
const OPERATIONS = "/v1/operations/reviews";
const SALES = "/v1/sales/reviews";
const body = {
  inventoryCsv: compras.inventory,
  salesCsv: compras.sales,
  chatText: compras.chat,
  today: compras.today,
};
const salesBody = { chatText: cobranza.chat, ledgerCsv: cobranza.ledger, today: cobranza.today };
const opsBody = { chatText: andina.chat, sheetCsv: andina.sheet, today: "2026-11-29" };
const USERS = {
  "tok-a": { userId: "u-a", tenantId: "t-a" },
  "tok-b": { userId: "u-b", tenantId: "t-b" },
};
const TENANTS = {
  "t-a": { id: "t-a", plan: "free" as const, locale: "es" as const },
  "t-b": { id: "t-b", plan: "pro" as const, locale: "en" as const },
};

let deps: ApiDeps;
let full: PurchasingApiDeps;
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

describe("purchasing reviews (M3-R7)", () => {
  it("creates a review for the session tenant and ignores tenantId in body and query", async () => {
    const res = await call("POST", `${PURCHASING}?tenantId=t-b`, {
      token: "tok-a",
      json: { ...body, tenantId: "t-b" },
    });
    expect(res.status).toBe(201);
    const r = await res.json();
    expectSchema("PurchasingReview", r);
    expect(r).toMatchObject({ id: "r1", module: "purchasing", source: "live", costUsd: 0 });
    expect(r.counts).toEqual({ items: 7, quotes: 6, suggestions: 3, stockouts: 2 });
    expect(r).not.toHaveProperty("tenantId");
    expect(await full.purchasing.reviews.get("t-b", "r1")).toBeNull();
    expect(await full.purchasing.reviews.get("t-a", "r1")).not.toBeNull();
  });

  it("the contract accepts the request body the API accepts", () => {
    expectSchema("PurchasingReviewInput", body);
  });

  it("accepts a body without chatText and uses the sheet lead times", async () => {
    const { chatText: _c, ...rest } = body;
    const res = await call("POST", PURCHASING, { token: "tok-b", json: rest });
    expect(res.status).toBe(201);
    const r = await res.json();
    expectSchema("PurchasingReview", r);
    expect(r.findings.quotes).toEqual([]);
  });

  it("lists, gets and deletes only the session tenant's purchasing reviews", async () => {
    await call("POST", PURCHASING, { token: "tok-a", json: body });
    const list = await (await call("GET", PURCHASING, { token: "tok-a" })).json();
    expectSchema("ReviewList", list);
    expect(list.items.map((i: { id: string; module: string }) => [i.id, i.module])).toEqual([
      ["r1", "purchasing"],
    ]);
    expect((await (await call("GET", PURCHASING, { token: "tok-b" })).json()).items).toEqual([]);

    const got = await call("GET", `${PURCHASING}/r1`, { token: "tok-a" });
    expect(got.status).toBe(200);
    expectSchema("PurchasingReview", await got.json());
    await expectError(
      await call("GET", `${PURCHASING}/r1`, { token: "tok-b" }),
      404,
      "review.not_found",
      "en",
    );
    await expectError(
      await call("DELETE", `${PURCHASING}/r1`, { token: "tok-b" }),
      404,
      "review.not_found",
      "en",
    );

    const del = await call("DELETE", `${PURCHASING}/r1`, { token: "tok-a" });
    expect(del.status).toBe(204);
    await expectError(
      await call("GET", `${PURCHASING}/r1`, { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
  });

  it.each([
    ["non-JSON body", { raw: "{not json" }],
    ["missing inventoryCsv", { json: { salesCsv: compras.sales } }],
    ["sales body", { json: salesBody }],
    ["bad today", { json: { ...body, today: "30/11/2026" } }],
    ["malformed chat", { json: { ...body, chatText: "hola" } }],
    ["inventory without columns", { json: { ...body, inventoryCsv: "a,b\n1,2\n" } }],
    [
      "sales with a decimal quantity",
      { json: { ...body, salesCsv: "fecha,sku,cantidad\n2026-11-29,ACE-101,1.5\n" } },
    ],
  ])("%s → 400 input.invalid", async (_name, opts) => {
    await expectError(
      await call("POST", PURCHASING, { token: "tok-b", ...opts }),
      400,
      "input.invalid",
      "en",
    );
  });

  it("wrong method → 404 route.not_found", async () => {
    await expectError(
      await call("PUT", PURCHASING, { token: "tok-a" }),
      404,
      "route.not_found",
      "es",
    );
    await expectError(
      await call("POST", `${PURCHASING}/r1`, { token: "tok-a" }),
      404,
      "route.not_found",
      "es",
    );
  });

  it("requires a session", async () => {
    await expectError(await call("GET", PURCHASING), 401, "auth.required", "es");
  });

  it("a deployment without module 3 answers route.not_found", async () => {
    const { purchasing: _p, ...rest } = full;
    deps = rest;
    await expectError(
      await call("POST", PURCHASING, { token: "tok-a", json: body }),
      404,
      "route.not_found",
      "es",
    );
  });
});

describe("modules do not see each other's reviews (M3-R7)", () => {
  it("operations and sales ids answer 404 under purchasing, and the other way round", async () => {
    const idOf = async (path: string, json: unknown): Promise<string> =>
      (await (await call("POST", path, { token: "tok-a", json })).json()).id;
    const opsId = await idOf(OPERATIONS, opsBody);
    const salesId = await idOf(SALES, salesBody);
    const own = await idOf(PURCHASING, body);

    const mine = await (await call("GET", PURCHASING, { token: "tok-a" })).json();
    expect(mine.items.map((i: { id: string }) => i.id)).toEqual([own]);
    for (const id of [opsId, salesId]) {
      for (const method of ["GET", "DELETE"]) {
        await expectError(
          await call(method, `${PURCHASING}/${id}`, { token: "tok-a" }),
          404,
          "review.not_found",
          "es",
        );
      }
    }
    for (const base of [OPERATIONS, SALES]) {
      for (const method of ["GET", "DELETE"]) {
        await expectError(
          await call(method, `${base}/${own}`, { token: "tok-a" }),
          404,
          "review.not_found",
          "es",
        );
      }
    }
  });
});

describe("shared daily plan limit (M3-R7)", () => {
  it("operations, sales and purchasing reviews draw from one quota", async () => {
    const posts: Array<[string, unknown]> = [
      [OPERATIONS, opsBody],
      [OPERATIONS, opsBody],
      [SALES, salesBody],
      [PURCHASING, body],
      [PURCHASING, body],
    ];
    for (const [path, json] of posts) {
      expect((await call("POST", path, { token: "tok-a", json })).status).toBe(201);
    }
    for (const [path, json] of [
      [PURCHASING, body],
      [SALES, salesBody],
      [OPERATIONS, opsBody],
    ] as Array<[string, unknown]>) {
      await expectError(
        await call("POST", path, { token: "tok-a", json }),
        402,
        "plan.limit_reached",
        "es",
      );
    }
  });
});

describe("sqlDeps wires module 3 over node:sqlite", () => {
  it("creates, gets, isolates and deletes a purchasing review", async () => {
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    let n = 0;
    deps = await sqlDeps({
      db,
      auth: fakeAuth({ users: USERS, tenants: TENANTS }),
      now: () => NOW,
      newId: () => `q${++n}`,
    });
    const res = await call("POST", PURCHASING, { token: "tok-a", json: body });
    expect(res.status).toBe(201);
    expectSchema("PurchasingReview", await res.json());
    const got = await call("GET", `${PURCHASING}/q1`, { token: "tok-a" });
    expectSchema("PurchasingReview", await got.json());
    expect((await (await call("GET", PURCHASING, { token: "tok-b" })).json()).items).toEqual([]);
    await expectError(
      await call("DELETE", `${PURCHASING}/q1`, { token: "tok-b" }),
      404,
      "review.not_found",
      "en",
    );
    expect((await call("DELETE", `${PURCHASING}/q1`, { token: "tok-a" })).status).toBe(204);
  });
});
