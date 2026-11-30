import {
  FakeAuth,
  SqlMembershipRepository,
  SqlMeter,
  SqlReminderRepository,
  SqlReviewRepository,
  type AuthPort,
  type FakeUser,
  type SqlDatabase,
  type Tenant,
} from "@acervo/core";
import type { LlmPort } from "@acervo/engine";
import { DemoLlm, evalRecordings, OllamaLlm } from "@acervo/module-operations";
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
  /** The operations model; the demo recordings when absent. */
  llm?: OperationsLlm;
}

export interface OperationsLlm {
  llm: LlmPort;
  llmProvider: string;
}

let recordings: ReturnType<typeof evalRecordings> | null = null;

const demoLlm = async (): Promise<OperationsLlm> => ({
  llm: new DemoLlm(await (recordings ??= evalRecordings())),
  llmProvider: "demo",
});

/**
 * M7-R7: `ACERVO_LLM` picks the operations model. Unset or `demo` → recorded answers;
 * `ollama` → a local model on a loopback URL (`ACERVO_OLLAMA_URL`, `ACERVO_OLLAMA_MODEL`).
 * Any other value fails at start-up rather than silently falling back.
 */
export async function operationsLlm(
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch,
): Promise<OperationsLlm> {
  const choice = env["ACERVO_LLM"] ?? "demo";
  if (choice === "demo") return demoLlm();
  if (choice === "ollama") {
    return {
      llm: new OllamaLlm({
        baseUrl: env["ACERVO_OLLAMA_URL"] ?? "http://127.0.0.1:11434",
        model: env["ACERVO_OLLAMA_MODEL"] ?? "qwen3:8b",
        fetch: fetchFn,
      }),
      llmProvider: "ollama",
    };
  }
  throw new Error(`ACERVO_LLM must be demo or ollama, got ${choice}`);
}

/** Wires the API over any D1-shaped database; the demo LLM unless `llm` is given (no keys). */
export async function sqlDeps(opts: SqlDepsOptions): Promise<FullApiDeps> {
  const now = opts.now ?? (() => new Date());
  const newId = opts.newId ?? (() => crypto.randomUUID());
  // One reviews table for every module, so the daily plan quota is shared (ADR 0008).
  const reviews = new SqlReviewRepository(opts.db);
  // One meter for every model-calling module, so the daily AI budget is shared too.
  const meter = new SqlMeter(opts.db);
  const { llm, llmProvider } = opts.llm ?? (await demoLlm());
  return {
    auth: opts.auth,
    operations: {
      llm,
      llmProvider,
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
    profile: { members: new SqlMembershipRepository(opts.db), now, newId },
  };
}

export function fakeAuth(dir: FakeDirectory): AuthPort {
  return new FakeAuth(dir.users, dir.tenants);
}
