import {
  FakeAuth,
  SqlMeter,
  SqlReviewRepository,
  type AuthPort,
  type FakeUser,
  type SqlDatabase,
  type Tenant,
} from "@acervo/core";
import { DemoLlm, evalRecordings } from "@acervo/module-operations";
import type { ApiDeps } from "./handler";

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
export async function sqlDeps(opts: SqlDepsOptions): Promise<ApiDeps> {
  return {
    auth: opts.auth,
    operations: {
      llm: new DemoLlm(await (recordings ??= evalRecordings())),
      llmProvider: "demo",
      reviews: new SqlReviewRepository(opts.db),
      meter: new SqlMeter(opts.db),
      now: opts.now ?? (() => new Date()),
      newId: opts.newId ?? (() => crypto.randomUUID()),
    },
  };
}

export function fakeAuth(dir: FakeDirectory): AuthPort {
  return new FakeAuth(dir.users, dir.tenants);
}
