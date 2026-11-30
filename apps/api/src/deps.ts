import {
  FakeAuth,
  SqlMeter,
  SqlReminderRepository,
  SqlReviewRepository,
  type AuthPort,
  type FakeUser,
  type SqlDatabase,
  type Tenant,
} from "@acervo/core";
import { DemoLlm, evalRecordings } from "@acervo/module-operations";
import { rulesEngine } from "@acervo/module-questions";
import type { FullApiDeps } from "./handler";

/** Token → user and tenant records for `FakeAuth` (ADR 0005); loaded from the seed pack. */
export interface FakeDirectory {
  users: Record<string, FakeUser>;
  tenants: Record<string, Tenant>;
}

export interface SqlDepsOptions {
  db: SqlDatabase;
  auth: AuthPort;
  now?: () => Date;
  newId?: () => string;
}

let recordings: ReturnType<typeof evalRecordings> | null = null;

/** Wires the API over any D1-shaped database with the demo LLM (no network, no keys). */
export async function sqlDeps(opts: SqlDepsOptions): Promise<FullApiDeps> {
  const now = opts.now ?? (() => new Date());
  const newId = opts.newId ?? (() => crypto.randomUUID());
  // One reviews table for every module, so the daily plan quota is shared (ADR 0008).
  const reviews = new SqlReviewRepository(opts.db);
  // One meter for every model-calling module, so the daily AI budget is shared too.
  const meter = new SqlMeter(opts.db);
  return {
    auth: opts.auth,
    operations: {
      llm: new DemoLlm(await (recordings ??= evalRecordings())),
      llmProvider: "demo",
      reviews,
      meter,
      now,
      newId,
    },
    sales: { reviews, reminders: new SqlReminderRepository(opts.db), now, newId },
    purchasing: { reviews, now, newId },
    processes: { reviews, now, newId },
    questions: { engine: rulesEngine, reviews, meter, now, newId },
    onboarding: { reviews, now, newId },
  };
}

export function fakeAuth(dir: FakeDirectory): AuthPort {
  return new FakeAuth(dir.users, dir.tenants);
}
