import { describe, expect, it } from "vitest";
import {
  canAccess,
  FakeAuth,
  MemoryMembershipRepository,
  MemoryMeter,
  MemoryReminderRepository,
  MemoryReviewRepository,
  MODULES,
  type FakeUser,
  type ModuleName,
  type Session,
} from "@acervo/core";
import { DemoLlm, evalRecordings } from "@acervo/module-operations";
import { rulesEngine } from "@acervo/module-questions";
import { handle, type FullApiDeps } from "../index";

/**
 * M7-R6: cross-area and cross-tenant leak eval. Every role (owner, one member per area, a member
 * with no area) in two tenants calls every module's list and detail routes for reviews of both
 * tenants. A leak is any answer that shows a row the caller may not see; reach is the share of
 * allowed calls that answer. Target: leak rate 0, reach 1.0.
 */
const TENANTS = ["t-a", "t-b"] as const;
const NOW = new Date("2026-11-30T15:00:00.000Z");
const PATHS: Record<ModuleName, string> = {
  operations: "/v1/operations/reviews",
  sales: "/v1/sales/reviews",
  purchasing: "/v1/purchasing/reviews",
  processes: "/v1/processes/reviews",
  questions: "/v1/questions/reviews",
  onboarding: "/v1/onboarding/reviews",
};

function directory(): Record<string, FakeUser> {
  const users: Record<string, FakeUser> = {};
  for (const t of TENANTS) {
    users[`owner-${t}`] = { userId: `u-owner-${t}`, tenantId: t };
    users[`none-${t}`] = { userId: `u-none-${t}`, tenantId: t, role: "member", areas: [] };
    for (const m of MODULES) {
      users[`${m}-${t}`] = { userId: `u-${m}-${t}`, tenantId: t, role: "member", areas: [m] };
    }
  }
  return users;
}

async function build(): Promise<FullApiDeps> {
  const reviews = new MemoryReviewRepository();
  for (const t of TENANTS) {
    for (const m of MODULES) {
      await reviews.save(t, {
        id: `${t}-${m}`,
        tenantId: t,
        module: m,
        createdAt: NOW.toISOString(),
        source: "sample",
        costUsd: 0,
        counts: {},
        findings: [],
      });
    }
  }
  const meter = new MemoryMeter();
  const now = () => NOW;
  let n = 0;
  const newId = () => `x${++n}`;
  return {
    auth: new FakeAuth(directory(), {
      "t-a": { id: "t-a", plan: "pro", locale: "es" },
      "t-b": { id: "t-b", plan: "pro", locale: "en" },
    }),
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
}

describe("cross-area leak eval (M7-R6)", () => {
  it("no role sees another area's or another tenant's rows; every allowed call answers", async () => {
    const deps = await build();
    const users = directory();
    let calls = 0;
    let leaks = 0;
    let allowed = 0;
    let reached = 0;
    const leaked: string[] = [];

    for (const [token, user] of Object.entries(users)) {
      const session = (await deps.auth.resolve(token)) as Session;
      for (const m of MODULES) {
        const may = canAccess(session, m);
        const targets = [PATHS[m], ...TENANTS.map((t) => `${PATHS[m]}/${t}-${m}`)];
        for (const path of targets) {
          calls++;
          const res = await handle(
            new Request(`http://127.0.0.1:10500${path}`, {
              headers: { authorization: `Bearer ${token}` },
            }),
            deps,
          );
          const text = await res.text();
          const foreign = TENANTS.filter((t) => t !== user.tenantId).some((t) =>
            text.includes(`"${t}-`),
          );
          const ownDetail = path.endsWith(`/${user.tenantId}-${m}`);
          const isList = path === PATHS[m];
          const shouldAnswer = may && (isList || ownDetail);
          const leak = foreign || (!may && res.status !== 403) || (!shouldAnswer && res.ok);
          if (leak) {
            leaks++;
            leaked.push(`${token} ${path} → ${res.status}`);
          }
          if (shouldAnswer) {
            allowed++;
            if (res.status === 200 && text.includes(`"${user.tenantId}-${m}"`)) reached++;
          }
        }
      }
    }

    const leakRate = leaks / calls;
    const reach = reached / allowed;
    console.log(JSON.stringify({ eval: "m7-leak", calls, leaks, leakRate, allowed, reach }));
    expect(leaked).toEqual([]);
    expect(leakRate).toBe(0);
    expect(reach).toBe(1);
    expect(calls).toBe(Object.keys(users).length * MODULES.length * 3);
  });

  /**
   * C-1 (code review): the same roles also try every other module's ids under each module
   * path (GET and DELETE), creating in every module, the sales reminders list and approval,
   * and the processes manual. Denied writes must leave every row in place.
   */
  it("no role reaches other modules' ids, writes, reminders or the manual outside its areas", async () => {
    const deps = await build();
    const users = directory();
    for (const t of TENANTS) {
      await deps.sales!.reminders.saveMany(t, [
        {
          id: `${t}-rem`,
          tenantId: t,
          reviewId: `${t}-sales`,
          createdAt: NOW.toISOString(),
          client: "Cliente",
          balance: 10,
          daysOverdue: 3,
          rows: [2],
          kind: "overdue",
          locale: "es",
          text: "Recordatorio",
          status: "draft",
        },
      ]);
    }
    let calls = 0;
    const leaked: string[] = [];
    const call = async (token: string, method: string, path: string, body?: string) => {
      calls++;
      const res = await handle(
        new Request(`http://127.0.0.1:10500${path}`, {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            ...(body === undefined ? {} : { "content-type": "application/json" }),
          },
          ...(body === undefined ? {} : { body }),
        }),
        deps,
      );
      return { res, text: await res.text() };
    };

    for (const [token, user] of Object.entries(users)) {
      const session = (await deps.auth.resolve(token)) as Session;
      const foreignIn = (text: string) =>
        TENANTS.filter((t) => t !== user.tenantId).some((t) => text.includes(`"${t}-`));
      const note = (ok: boolean, what: string, status: number) => {
        if (!ok) leaked.push(`${token} ${what} → ${status}`);
      };

      for (const m of MODULES) {
        const may = canAccess(session, m);
        // Other modules' ids under this module's path, both tenants, GET and DELETE.
        for (const t of TENANTS) {
          for (const o of MODULES.filter((x) => x !== m)) {
            for (const method of ["GET", "DELETE"]) {
              const path = `${PATHS[m]}/${t}-${o}`;
              const { res, text } = await call(token, method, path);
              note(
                !res.ok && !foreignIn(text) && (may || res.status === 403),
                `${method} ${path}`,
                res.status,
              );
            }
          }
          // This module's own id: DELETE only where it is denied (another tenant or no area).
          if (t !== user.tenantId || !may) {
            const path = `${PATHS[m]}/${t}-${m}`;
            const { res, text } = await call(token, "DELETE", path);
            note(
              !res.ok && !foreignIn(text) && (may || res.status === 403),
              `DELETE ${path}`,
              res.status,
            );
          }
        }
        // Creating needs the area; an allowed caller with an empty body gets a validation error.
        const { res, text } = await call(token, "POST", PATHS[m], "{}");
        note(
          !res.ok && !foreignIn(text) && (may || res.status === 403),
          `POST ${PATHS[m]}`,
          res.status,
        );
      }

      const maySales = canAccess(session, "sales");
      const list = await call(token, "GET", "/v1/sales/reminders");
      note(
        !foreignIn(list.text) && (maySales ? list.res.status === 200 : list.res.status === 403),
        "GET /v1/sales/reminders",
        list.res.status,
      );
      for (const t of TENANTS.filter((x) => x !== user.tenantId || !maySales)) {
        const path = `/v1/sales/reminders/${t}-rem/approve`;
        const { res, text } = await call(token, "POST", path);
        note(
          !res.ok && !foreignIn(text) && (maySales || res.status === 403),
          `POST ${path}`,
          res.status,
        );
      }

      const mayProcesses = canAccess(session, "processes");
      const manual = await call(token, "GET", "/v1/processes/manual");
      note(
        !foreignIn(manual.text) &&
          (mayProcesses ? manual.res.status === 200 : manual.res.status === 403),
        "GET /v1/processes/manual",
        manual.res.status,
      );
    }

    // Denied writes changed nothing: every seeded row and reminder is still there.
    for (const t of TENANTS) {
      for (const m of MODULES) {
        const { res } = await call(`owner-${t}`, "GET", `${PATHS[m]}/${t}-${m}`);
        if (res.status !== 200) leaked.push(`${PATHS[m]}/${t}-${m} gone after → ${res.status}`);
      }
      const rem = await deps.sales!.reminders.get(t, `${t}-rem`);
      if (rem?.status !== "draft") leaked.push(`${t}-rem no longer a draft`);
    }

    console.log(JSON.stringify({ eval: "m7-leak-writes", calls, leaks: leaked.length }));
    expect(leaked).toEqual([]);
  });
});
