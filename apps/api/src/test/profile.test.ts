import { beforeEach, describe, expect, it } from "vitest";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import {
  CATALOGS,
  FakeAuth,
  MemoryMembershipRepository,
  MemoryMeter,
  MemoryReminderRepository,
  MemoryReviewRepository,
  MODULES,
  type FakeUser,
} from "@acervo/core";
import { DemoLlm, evalRecordings } from "@acervo/module-operations";
import { rulesEngine } from "@acervo/module-questions";
import andina from "../../../../packages/engine/evals/cases/andina-seed.json";
import openapi from "../../../../contracts/openapi.json";
import { handle, type FullApiDeps } from "../index";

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
const ISS = "https://idp.example.test";
const USERS: Record<string, FakeUser> = {
  "tok-a": { userId: "u-a", tenantId: "t-a" },
  "tok-seller": { userId: "u-s", tenantId: "t-a", role: "member", areas: ["sales"] },
  "tok-ops": { userId: "u-o", tenantId: "t-a", role: "member", areas: ["operations", "processes"] },
  "tok-none": { userId: "u-n", tenantId: "t-a", role: "member", areas: [] },
  "tok-b": { userId: "u-b", tenantId: "t-b" },
};
const TENANTS = {
  "t-a": { id: "t-a", plan: "pro" as const, locale: "es" as const },
  "t-b": { id: "t-b", plan: "pro" as const, locale: "en" as const },
};

let deps: FullApiDeps;
let reviews: MemoryReviewRepository;
let meter: MemoryMeter;
let ids = 0;

beforeEach(async () => {
  ids = 0;
  reviews = new MemoryReviewRepository();
  meter = new MemoryMeter();
  const now = () => NOW;
  const newId = () => `r${++ids}`;
  deps = {
    auth: new FakeAuth(USERS, TENANTS),
    operations: {
      llm: new DemoLlm(await evalRecordings()),
      llmProvider: "demo",
      reviews,
      meter,
      now,
      newId,
    },
    sales: { reviews, reminders: new MemoryReminderRepository(), now, newId },
    purchasing: { reviews, now, newId },
    processes: { reviews, now, newId },
    questions: { engine: rulesEngine, reviews, meter, now, newId },
    onboarding: { reviews, now, newId },
    profile: { members: new MemoryMembershipRepository(), now, newId },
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
  expect(b.error.message).toBe((CATALOGS[locale] as Record<string, string>)[code]);
}

/** Every module route, keyed by the module that guards it (M7-R2). */
const ROUTES: [string, string, string][] = [
  ["operations", "GET", "/v1/operations/reviews"],
  ["operations", "POST", "/v1/operations/reviews"],
  ["operations", "GET", "/v1/operations/reviews/r1"],
  ["operations", "DELETE", "/v1/operations/reviews/r1"],
  ["sales", "GET", "/v1/sales/reviews"],
  ["sales", "POST", "/v1/sales/reviews"],
  ["sales", "GET", "/v1/sales/reviews/r1"],
  ["sales", "DELETE", "/v1/sales/reviews/r1"],
  ["sales", "GET", "/v1/sales/reminders"],
  ["sales", "POST", "/v1/sales/reminders/m1/approve"],
  ["purchasing", "GET", "/v1/purchasing/reviews"],
  ["purchasing", "POST", "/v1/purchasing/reviews"],
  ["purchasing", "GET", "/v1/purchasing/reviews/r1"],
  ["purchasing", "DELETE", "/v1/purchasing/reviews/r1"],
  ["processes", "GET", "/v1/processes/reviews"],
  ["processes", "POST", "/v1/processes/reviews"],
  ["processes", "GET", "/v1/processes/reviews/r1"],
  ["processes", "DELETE", "/v1/processes/reviews/r1"],
  ["processes", "GET", "/v1/processes/manual"],
  ["questions", "GET", "/v1/questions/reviews"],
  ["questions", "POST", "/v1/questions/reviews"],
  ["questions", "GET", "/v1/questions/reviews/r1"],
  ["questions", "DELETE", "/v1/questions/reviews/r1"],
  ["onboarding", "GET", "/v1/onboarding/reviews"],
  ["onboarding", "POST", "/v1/onboarding/reviews"],
  ["onboarding", "GET", "/v1/onboarding/reviews/r1"],
  ["onboarding", "DELETE", "/v1/onboarding/reviews/r1"],
];

describe("area check on module routes (M7-R2)", () => {
  it("covers every module", () => {
    expect([...new Set(ROUTES.map(([m]) => m))]).toEqual([...MODULES]);
  });

  it.each(ROUTES)(
    "%s: %s %s → 403 for a member without that area",
    async (module, method, path) => {
      const json = method === "POST" ? {} : undefined;
      for (const token of ["tok-seller", "tok-ops", "tok-none"]) {
        const areas = USERS[token]!.areas ?? [];
        if ((areas as readonly string[]).includes(module)) continue;
        await expectError(await call(method, path, { token, json }), 403, "auth.forbidden", "es");
      }
    },
  );

  it("refuses before any read or write: nothing stored, nothing metered, nothing deleted", async () => {
    const created = await call("POST", "/v1/operations/reviews", {
      token: "tok-a",
      json: { chatText: andina.chat, sheetCsv: andina.sheet, today: "2026-11-29" },
    });
    expect(created.status).toBe(201);
    const { id } = await created.json();
    const before = (await reviews.list("t-a")).length;
    const metered = await meter.spentSince("t-a", "1970-01-01T00:00:00.000Z");

    const post = await call("POST", "/v1/operations/reviews", {
      token: "tok-seller",
      json: { chatText: andina.chat, sheetCsv: andina.sheet, today: "2026-11-29" },
    });
    await expectError(post, 403, "auth.forbidden", "es");
    const del = await call("DELETE", `/v1/operations/reviews/${id}`, { token: "tok-seller" });
    await expectError(del, 403, "auth.forbidden", "es");

    expect((await reviews.list("t-a")).length).toBe(before);
    expect(await reviews.get("t-a", id)).not.toBeNull();
    expect(await meter.spentSince("t-a", "1970-01-01T00:00:00.000Z")).toEqual(metered);
  });

  it("a member reaches its own areas; the owner reaches all", async () => {
    expect((await call("GET", "/v1/sales/reviews", { token: "tok-seller" })).status).toBe(200);
    expect((await call("GET", "/v1/sales/reminders", { token: "tok-seller" })).status).toBe(200);
    expect((await call("GET", "/v1/processes/manual", { token: "tok-ops" })).status).toBe(200);
    for (const [, method, path] of ROUTES.filter(([, m]) => m === "GET")) {
      expect([200, 404], path).toContain((await call(method, path, { token: "tok-a" })).status);
    }
  });

  it("no session is still 401, before the area check", async () => {
    await expectError(await call("GET", "/v1/sales/reviews"), 401, "auth.required", "es");
  });
});

describe("GET /v1/profile (M7-R2)", () => {
  it("answers any session with its role, areas and reachable modules", async () => {
    const res = await call("GET", "/v1/profile", { token: "tok-ops" });
    expect(res.status).toBe(200);
    const b = await res.json();
    expectSchema("Profile", b);
    expect(b).toEqual({
      tenantId: "t-a",
      userId: "u-o",
      plan: "pro",
      locale: "es",
      role: "member",
      areas: ["operations", "processes"],
      modules: ["operations", "processes"],
    });
    const none = await (await call("GET", "/v1/profile", { token: "tok-none" })).json();
    expect(none.modules).toEqual([]);
    const owner = await (await call("GET", "/v1/profile", { token: "tok-b" })).json();
    expect(owner).toMatchObject({ tenantId: "t-b", role: "owner", modules: [...MODULES] });
  });

  it("needs a session and only answers GET", async () => {
    await expectError(await call("GET", "/v1/profile"), 401, "auth.required", "es");
    await expectError(
      await call("POST", "/v1/profile", { token: "tok-a", json: {} }),
      404,
      "route.not_found",
      "es",
    );
  });
});

const MEMBERS = "/v1/profile/members";
const add = (token: string, json: unknown) => call("POST", MEMBERS, { token, json });

describe("members routes (M7-R5)", () => {
  it("the owner adds, lists, changes and removes members of its own tenant", async () => {
    const res = await add("tok-a", { issuer: ISS, subject: "sub-1", areas: ["sales"] });
    expect(res.status).toBe(201);
    const m = await res.json();
    expectSchema("Member", m);
    expect(m).toMatchObject({ issuer: ISS, subject: "sub-1", role: "member", areas: ["sales"] });
    expect(m.createdAt).toBe(NOW.toISOString());
    expect(m).not.toHaveProperty("tenantId");

    const list = await (await call("GET", MEMBERS, { token: "tok-a" })).json();
    expectSchema("MemberList", list);
    expect(list.items.map((x: { userId: string }) => x.userId)).toEqual([m.userId]);

    const put = await call("PUT", `${MEMBERS}/${m.userId}`, {
      token: "tok-a",
      json: { areas: ["purchasing", "operations"] },
    });
    expect(put.status).toBe(200);
    expect((await put.json()).areas).toEqual(["purchasing", "operations"]);

    const del = await call("DELETE", `${MEMBERS}/${m.userId}`, { token: "tok-a" });
    expect(del.status).toBe(204);
    expect((await (await call("GET", MEMBERS, { token: "tok-a" })).json()).items).toEqual([]);
    expect(await deps.profile!.members.findByIdentity(ISS, "sub-1")).toBeNull();
  });

  it("the tenant comes from the session: a tenantId in body or query is ignored", async () => {
    const res = await call("POST", `${MEMBERS}?tenantId=t-b`, {
      token: "tok-a",
      json: { issuer: ISS, subject: "sub-1", areas: ["sales"], tenantId: "t-b", role: "owner" },
    });
    expect(res.status).toBe(201);
    expect((await res.json()).role).toBe("member");
    expect((await deps.profile!.members.findByIdentity(ISS, "sub-1"))?.tenantId).toBe("t-a");
    expect((await deps.profile!.members.list("t-b")).length).toBe(0);
    const listB = await (await call("GET", `${MEMBERS}?tenantId=t-a`, { token: "tok-b" })).json();
    expect(listB.items).toEqual([]);
  });

  it("another tenant's member behaves as absent (404) for update and removal", async () => {
    const m = await (
      await add("tok-a", { issuer: ISS, subject: "sub-1", areas: ["sales"] })
    ).json();
    const path = `${MEMBERS}/${m.userId}`;
    await expectError(
      await call("PUT", path, { token: "tok-b", json: { areas: ["operations"] } }),
      404,
      "member.not_found",
      "en",
    );
    await expectError(
      await call("DELETE", path, { token: "tok-b" }),
      404,
      "member.not_found",
      "en",
    );
    expect((await deps.profile!.members.findByIdentity(ISS, "sub-1"))?.areas).toEqual(["sales"]);
    await expectError(
      await call("DELETE", `${MEMBERS}/nobody`, { token: "tok-a" }),
      404,
      "member.not_found",
      "es",
    );
  });

  it.each(["tok-seller", "tok-ops", "tok-none"])(
    "a member (%s) gets 403 on every members route",
    async (token) => {
      await expectError(await call("GET", MEMBERS, { token }), 403, "auth.forbidden", "es");
      await expectError(
        await add(token, { issuer: ISS, subject: "sub-9", areas: ["sales"] }),
        403,
        "auth.forbidden",
        "es",
      );
      await expectError(
        await call("PUT", `${MEMBERS}/u-s`, { token, json: { areas: [...MODULES] } }),
        403,
        "auth.forbidden",
        "es",
      );
      await expectError(
        await call("DELETE", `${MEMBERS}/u-a`, { token }),
        403,
        "auth.forbidden",
        "es",
      );
    },
  );

  it.each([
    ["unknown area", { issuer: ISS, subject: "s", areas: ["billing"] }],
    ["areas missing", { issuer: ISS, subject: "s" }],
    ["repeated area", { issuer: ISS, subject: "s", areas: ["sales", "sales"] }],
    ["empty subject", { issuer: ISS, subject: "", areas: ["sales"] }],
    ["issuer not https", { issuer: "http://idp.example.test", subject: "s", areas: ["sales"] }],
  ])("POST with %s → 400 input.invalid", async (_label, json) => {
    await expectError(await add("tok-a", json), 400, "input.invalid", "es");
  });

  it("a duplicate identity is input.invalid, in this or another tenant", async () => {
    expect((await add("tok-a", { issuer: ISS, subject: "sub-1", areas: ["sales"] })).status).toBe(
      201,
    );
    await expectError(
      await add("tok-a", { issuer: ISS, subject: "sub-1", areas: ["operations"] }),
      400,
      "input.invalid",
      "es",
    );
    await expectError(
      await add("tok-b", { issuer: ISS, subject: "sub-1", areas: ["sales"] }),
      400,
      "input.invalid",
      "en",
    );
  });

  it("PUT with unknown areas → 400; the owner cannot change its own areas or remove itself", async () => {
    const m = await (
      await add("tok-a", { issuer: ISS, subject: "sub-1", areas: ["sales"] })
    ).json();
    await expectError(
      await call("PUT", `${MEMBERS}/${m.userId}`, { token: "tok-a", json: { areas: ["x"] } }),
      400,
      "input.invalid",
      "es",
    );
    await expectError(
      await call("PUT", `${MEMBERS}/u-a`, { token: "tok-a", json: { areas: ["sales"] } }),
      400,
      "input.invalid",
      "es",
    );
    await expectError(
      await call("DELETE", `${MEMBERS}/u-a`, { token: "tok-a" }),
      400,
      "input.invalid",
      "es",
    );
  });

  it("wrong methods → 404; a deployment without the profile store answers route.not_found", async () => {
    await expectError(
      await call("PATCH", MEMBERS, { token: "tok-a" }),
      404,
      "route.not_found",
      "es",
    );
    await expectError(
      await call("GET", `${MEMBERS}/u-s`, { token: "tok-a" }),
      404,
      "route.not_found",
      "es",
    );
    delete (deps as { profile?: unknown }).profile;
    await expectError(await call("GET", MEMBERS, { token: "tok-a" }), 404, "route.not_found", "es");
    expect((await call("GET", "/v1/profile", { token: "tok-a" })).status).toBe(200);
  });
});
