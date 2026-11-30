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
});
