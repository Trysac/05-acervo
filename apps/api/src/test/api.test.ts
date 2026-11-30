import { beforeEach, describe, expect, it } from "vitest";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { CATALOGS, FakeAuth, MemoryMeter, MemoryReviewRepository } from "@acervo/core";
import { DemoLlm, evalRecordings } from "@acervo/module-operations";
import andina from "../../../../packages/engine/evals/cases/andina-seed.json";
import openapi from "../../../../contracts/openapi.json";
import { handle, type ApiDeps } from "../index";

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
const body = { chatText: andina.chat, sheetCsv: andina.sheet, today: "2026-11-29" };

let deps: ApiDeps;
let ids = 0;

beforeEach(async () => {
  ids = 0;
  deps = {
    auth: new FakeAuth(
      { "tok-a": { userId: "u-a", tenantId: "t-a" }, "tok-b": { userId: "u-b", tenantId: "t-b" } },
      {
        "t-a": { id: "t-a", plan: "free", locale: "es" },
        "t-b": { id: "t-b", plan: "pro", locale: "en" },
      },
    ),
    operations: {
      llm: new DemoLlm(await evalRecordings()),
      llmProvider: "demo",
      reviews: new MemoryReviewRepository(),
      meter: new MemoryMeter(),
      now: () => NOW,
      newId: () => `r${++ids}`,
    },
  };
});

function call(
  method: string,
  path: string,
  opts: { token?: string; json?: unknown; raw?: string; headers?: Record<string, string> } = {},
): Promise<Response> {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.token) headers["authorization"] = `Bearer ${opts.token}`;
  let payload: string | undefined;
  if (opts.json !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(opts.json);
  } else if (opts.raw !== undefined) {
    headers["content-type"] = "application/json";
    payload = opts.raw;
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
  expect(res.headers.get("content-type")).toMatch(/application\/json/);
  const b = await res.json();
  expectSchema("Error", b);
  expect(b.error.code).toBe(code);
  expect(b.error.message).toBe(
    (CATALOGS[locale] as Record<string, string>)[code]?.replace("{limit}", "5"),
  );
}

describe("health", () => {
  it("answers without auth", async () => {
    const res = await call("GET", "/v1/health");
    expect(res.status).toBe(200);
    const b = await res.json();
    expectSchema("Health", b);
  });
});

describe("auth (R2)", () => {
  const routes: [string, string][] = [
    ["POST", "/v1/operations/reviews"],
    ["GET", "/v1/operations/reviews"],
    ["GET", "/v1/operations/reviews/r1"],
    ["DELETE", "/v1/operations/reviews/r1"],
  ];
  it.each(routes)("%s %s without a token → 401", async (method, path) => {
    const res = await call(method, path, method === "POST" ? { json: body } : {});
    await expectError(res, 401, "auth.required", "es");
  });
  it.each(routes)("%s %s with an unknown token → 401", async (method, path) => {
    const res = await call(method, path, {
      token: "nope",
      ...(method === "POST" ? { json: body } : {}),
    });
    await expectError(res, 401, "auth.required", "es");
  });
  it("uses Accept-Language when there is no session", async () => {
    const res = await call("GET", "/v1/operations/reviews", {
      headers: { "accept-language": "en-US" },
    });
    await expectError(res, 401, "auth.required", "en");
  });
});

describe("reviews (R3, R13)", () => {
  it("creates a review for the session tenant and ignores tenantId in body and query", async () => {
    const res = await call("POST", "/v1/operations/reviews?tenantId=t-b", {
      token: "tok-a",
      json: { ...body, tenantId: "t-b" },
    });
    expect(res.status).toBe(201);
    const r = await res.json();
    expectSchema("Review", r);
    expect(r).not.toHaveProperty("tenantId");
    expect(r.id).toBe("r1");
    expect(await deps.operations.reviews.get("t-a", "r1")).not.toBeNull();
    expect(await deps.operations.reviews.get("t-b", "r1")).toBeNull();
  });

  it("lists, gets and deletes only the session tenant's reviews", async () => {
    await call("POST", "/v1/operations/reviews", { token: "tok-a", json: body });

    const listA = await call("GET", "/v1/operations/reviews", { token: "tok-a" });
    expect(listA.status).toBe(200);
    const la = await listA.json();
    expectSchema("ReviewList", la);
    expect(la.items.map((i: { id: string }) => i.id)).toEqual(["r1"]);

    const listB = await (await call("GET", "/v1/operations/reviews", { token: "tok-b" })).json();
    expectSchema("ReviewList", listB);
    expect(listB.items).toEqual([]);

    const getA = await call("GET", "/v1/operations/reviews/r1", { token: "tok-a" });
    expect(getA.status).toBe(200);
    expectSchema("Review", await getA.json());

    await expectError(
      await call("GET", "/v1/operations/reviews/r1", { token: "tok-b" }),
      404,
      "review.not_found",
      "en",
    );
    await expectError(
      await call("DELETE", "/v1/operations/reviews/r1", { token: "tok-b" }),
      404,
      "review.not_found",
      "en",
    );

    const del = await call("DELETE", "/v1/operations/reviews/r1", { token: "tok-a" });
    expect(del.status).toBe(204);
    expect(await del.text()).toBe("");
    await expectError(
      await call("GET", "/v1/operations/reviews/r1", { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
    await expectError(
      await call("DELETE", "/v1/operations/reviews/r1", { token: "tok-a" }),
      404,
      "review.not_found",
      "es",
    );
  });

  it("encoded ids are decoded before lookup", async () => {
    const res = await call("GET", "/v1/operations/reviews/no%20such", { token: "tok-a" });
    await expectError(res, 404, "review.not_found", "es");
  });
});

describe("plan limit (R9)", () => {
  it("rejects the sixth free review of the day with 402", async () => {
    for (let i = 0; i < 5; i++) {
      expect(
        (await call("POST", "/v1/operations/reviews", { token: "tok-a", json: body })).status,
      ).toBe(201);
    }
    await expectError(
      await call("POST", "/v1/operations/reviews", { token: "tok-a", json: body }),
      402,
      "plan.limit_reached",
      "es",
    );
  });
});

describe("input validation (R11)", () => {
  const bad: [string, { json?: unknown; raw?: string }][] = [
    ["non-JSON body", { raw: "{not json" }],
    ["missing chatText", { json: { sheetCsv: andina.sheet } }],
    ["empty sheet", { json: { chatText: andina.chat, sheetCsv: "" } }],
    ["bad today", { json: { ...body, today: "29/11/2026" } }],
    ["array body", { json: [] }],
    ["malformed chat", { json: { chatText: "hola", sheetCsv: andina.sheet } }],
    [
      "header-only sheet",
      { json: { chatText: andina.chat, sheetCsv: andina.sheet.split("\n")[0] } },
    ],
  ];
  it.each(bad)("%s → 400 input.invalid with a catalog message", async (_name, opts) => {
    const res = await call("POST", "/v1/operations/reviews", { token: "tok-b", ...opts });
    await expectError(res, 400, "input.invalid", "en");
  });
});

describe("routing and failures", () => {
  it("unknown route → 404 route.not_found", async () => {
    await expectError(
      await call("GET", "/v1/nope", { token: "tok-a" }),
      404,
      "route.not_found",
      "es",
    );
  });
  it("wrong method on a known path → 404 route.not_found", async () => {
    await expectError(
      await call("PUT", "/v1/operations/reviews", { token: "tok-a" }),
      404,
      "route.not_found",
      "es",
    );
  });
  it("unexpected errors → 500 internal.error, never the raw message", async () => {
    deps.operations.reviews.list = async () => {
      throw new Error("db exploded: secret detail");
    };
    const res = await call("GET", "/v1/operations/reviews", { token: "tok-b" });
    const text = await res.clone().text();
    expect(text).not.toContain("secret detail");
    await expectError(res, 500, "internal.error", "en");
  });
});
