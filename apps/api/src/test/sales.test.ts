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
import openapi from "../../../../contracts/openapi.json";
import { fakeAuth, sqlDeps } from "../deps";
import { handle, type SalesApiDeps } from "../index";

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

const NOW = new Date("2026-11-29T15:00:00.000Z");
const BASE = "http://127.0.0.1:10500";
const SALES = "/v1/sales/reviews";
const REMINDERS = "/v1/sales/reminders";
const body = { chatText: cobranza.chat, ledgerCsv: cobranza.ledger, today: cobranza.today };
const opsBody = { chatText: andina.chat, sheetCsv: andina.sheet, today: "2026-11-29" };
const USERS = {
  "tok-a": { userId: "u-a", tenantId: "t-a" },
  "tok-b": { userId: "u-b", tenantId: "t-b" },
};
const TENANTS = {
  "t-a": { id: "t-a", plan: "free" as const, locale: "es" as const },
  "t-b": { id: "t-b", plan: "pro" as const, locale: "en" as const },
};

let deps: SalesApiDeps;
let ids = 0;

beforeEach(async () => {
  ids = 0;
  const reviews = new MemoryReviewRepository();
  const now = () => NOW;
  const newId = () => `r${++ids}`;
  deps = {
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
  };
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

async function reminders(token: string, query = ""): Promise<{ id: string; status: string }[]> {
  const res = await call("GET", `${REMINDERS}${query}`, { token });
  expect(res.status).toBe(200);
  const b = await res.json();
  expectSchema("ReminderList", b);
  return b.items;
}

describe("sales reviews (M2-R5, M2-R7)", () => {
  it("creates a review for the session tenant and ignores tenantId in body and query", async () => {
    const res = await call("POST", `${SALES}?tenantId=t-b`, {
      token: "tok-a",
      json: { ...body, tenantId: "t-b" },
    });
    expect(res.status).toBe(201);
    const r = await res.json();
    expectSchema("SalesReview", r);
    expect(r).toMatchObject({ id: "r1", module: "sales", source: "live", costUsd: 0 });
    expect(r).not.toHaveProperty("tenantId");
    expect(await deps.sales.reviews.get("t-b", "r1")).toBeNull();
    expect(await reminders("tok-a")).toHaveLength(4);
    expect(await reminders("tok-b")).toEqual([]);
  });

  it("lists, gets and deletes only the session tenant's sales reviews", async () => {
    await call("POST", SALES, { token: "tok-a", json: body });
    const list = await (await call("GET", SALES, { token: "tok-a" })).json();
    expectSchema("ReviewList", list);
    expect(list.items.map((i: { id: string }) => i.id)).toEqual(["r1"]);
    expect((await (await call("GET", SALES, { token: "tok-b" })).json()).items).toEqual([]);

    const got = await call("GET", `${SALES}/r1`, { token: "tok-a" });
    expect(got.status).toBe(200);
    expectSchema("SalesReview", await got.json());
    await expectError(
      await call("GET", `${SALES}/r1`, { token: "tok-b" }),
      404,
      "review.not_found",
      "en",
    );
    await expectError(
      await call("DELETE", `${SALES}/r1`, { token: "tok-b" }),
      404,
      "review.not_found",
      "en",
    );

    const del = await call("DELETE", `${SALES}/r1`, { token: "tok-a" });
    expect(del.status).toBe(204);
    await expectError(
      await call("GET", `${SALES}/r1`, { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
  });

  it("a deleted review hides its reminders (M2-R8)", async () => {
    await call("POST", SALES, { token: "tok-a", json: body });
    const [first] = await reminders("tok-a");
    await call("DELETE", `${SALES}/r1`, { token: "tok-a" });
    expect(await reminders("tok-a")).toEqual([]);
    await expectError(
      await call("POST", `${REMINDERS}/${first?.id}/approve`, { token: "tok-a" }),
      404,
      "reminder.not_found",
      "es",
    );
  });

  it.each([
    ["non-JSON body", { raw: "{not json" }],
    ["missing ledgerCsv", { json: { chatText: cobranza.chat } }],
    ["operations body", { json: opsBody }],
    ["bad today", { json: { ...body, today: "29/11/2026" } }],
    ["malformed chat", { json: { ...body, chatText: "hola" } }],
    ["ledger without columns", { json: { ...body, ledgerCsv: "a,b\n1,2\n" } }],
  ])("%s → 400 input.invalid", async (_name, opts) => {
    await expectError(
      await call("POST", SALES, { token: "tok-b", ...opts }),
      400,
      "input.invalid",
      "en",
    );
  });

  it("wrong method → 404 route.not_found", async () => {
    await expectError(await call("PUT", SALES, { token: "tok-a" }), 404, "route.not_found", "es");
    await expectError(
      await call("DELETE", REMINDERS, { token: "tok-a" }),
      404,
      "route.not_found",
      "es",
    );
    await expectError(
      await call("GET", `${REMINDERS}/x/approve`, { token: "tok-a" }),
      404,
      "route.not_found",
      "es",
    );
  });

  it("requires a session", async () => {
    await expectError(await call("GET", REMINDERS), 401, "auth.required", "es");
  });
});

describe("modules do not see each other's reviews (M2-R7)", () => {
  it("an operations id answers 404 under sales and the other way round", async () => {
    await call("POST", "/v1/operations/reviews", { token: "tok-a", json: opsBody });
    await call("POST", SALES, { token: "tok-a", json: body });
    const salesId = "r2";

    const ops = await (await call("GET", "/v1/operations/reviews", { token: "tok-a" })).json();
    expect(ops.items.map((i: { id: string }) => i.id)).toEqual(["r1"]);
    const sales = await (await call("GET", SALES, { token: "tok-a" })).json();
    expect(sales.items.map((i: { id: string }) => i.id)).toEqual([salesId]);

    await expectError(
      await call("GET", `${SALES}/r1`, { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
    await expectError(
      await call("DELETE", `${SALES}/r1`, { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
    await expectError(
      await call("GET", `/v1/operations/reviews/${salesId}`, { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
    await expectError(
      await call("DELETE", `/v1/operations/reviews/${salesId}`, { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
    expect(await deps.sales.reviews.get("t-a", salesId)).not.toBeNull();
  });
});

describe("reminder approval (M2-R6, M2-R7)", () => {
  it("approves a draft once with the session user, then answers 409", async () => {
    await call("POST", SALES, { token: "tok-a", json: body });
    const [first] = await reminders("tok-a", "?status=draft");
    const res = await call("POST", `${REMINDERS}/${first?.id}/approve`, { token: "tok-a" });
    expect(res.status).toBe(200);
    const r = await res.json();
    expectSchema("Reminder", r);
    expect(r).toMatchObject({
      id: first?.id,
      status: "approved",
      approvedBy: "u-a",
      approvedAt: NOW.toISOString(),
    });
    expect(r).not.toHaveProperty("tenantId");

    await expectError(
      await call("POST", `${REMINDERS}/${first?.id}/approve`, { token: "tok-a" }),
      409,
      "reminder.not_draft",
      "es",
    );
    expect((await reminders("tok-a", "?status=approved")).map((m) => m.id)).toEqual([first?.id]);
    expect(await reminders("tok-a", "?status=draft")).toHaveLength(3);
  });

  it("tenant B cannot approve tenant A's reminder", async () => {
    await call("POST", SALES, { token: "tok-a", json: body });
    const [first] = await reminders("tok-a");
    await expectError(
      await call("POST", `${REMINDERS}/${first?.id}/approve`, { token: "tok-b" }),
      404,
      "reminder.not_found",
      "en",
    );
    expect((await reminders("tok-a", "?status=draft")).map((m) => m.id)).toContain(first?.id);
  });

  it("an unknown status filter → 400 input.invalid", async () => {
    await expectError(
      await call("GET", `${REMINDERS}?status=sent`, { token: "tok-a" }),
      400,
      "input.invalid",
      "es",
    );
  });
});

describe("shared daily plan limit (M2-R9)", () => {
  it("operations and sales reviews draw from one quota", async () => {
    for (let i = 0; i < 3; i++) {
      expect(
        (await call("POST", "/v1/operations/reviews", { token: "tok-a", json: opsBody })).status,
      ).toBe(201);
    }
    for (let i = 0; i < 2; i++) {
      expect((await call("POST", SALES, { token: "tok-a", json: body })).status).toBe(201);
    }
    await expectError(
      await call("POST", SALES, { token: "tok-a", json: body }),
      402,
      "plan.limit_reached",
      "es",
    );
    await expectError(
      await call("POST", "/v1/operations/reviews", { token: "tok-a", json: opsBody }),
      402,
      "plan.limit_reached",
      "es",
    );
  });
});

describe("sqlDeps wires module 2 over node:sqlite", () => {
  it("creates a sales review, lists and approves its reminders", async () => {
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    let n = 0;
    deps = await sqlDeps({
      db,
      auth: fakeAuth({ users: USERS, tenants: TENANTS }),
      now: () => NOW,
      newId: () => `q${++n}`,
    });
    expect((await call("POST", SALES, { token: "tok-a", json: body })).status).toBe(201);
    const items = await reminders("tok-a");
    expect(items).toHaveLength(4);
    expect(await reminders("tok-b")).toEqual([]);
    const ok = await call("POST", `${REMINDERS}/${items[0]?.id}/approve`, { token: "tok-a" });
    expect(ok.status).toBe(200);
  });
});
