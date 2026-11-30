import {
  AppError,
  PLANS,
  priceCall,
  startOfUtcDay,
  type MeterPort,
  type Review,
  type ReviewRepository,
  type Session,
} from "@acervo/core";
import {
  detectContradictions,
  findCandidates,
  findOpenPromises,
  findOverdue,
  findOversold,
  hashPrompt,
  parseChatExport,
  parseSheetCsv,
  type ChatMessage,
  type Contradiction,
  type LlmPort,
  type OpenPromise,
  type Overdue,
  type Oversold,
  type SheetRow,
} from "@acervo/engine";
import { CONTRADICTION_PROMPTS, promptIdForHeader } from "@acervo/engine/lib/prompts";
import { DemoMissError } from "./demo-llm";

export interface OperationsFindings {
  promptId: string | null;
  contradictions: Contradiction[];
  oversold: Oversold[];
  overdue: Overdue[];
  openPromises: OpenPromise[];
}

export type OperationsReview = Review<OperationsFindings>;

export interface OperationsDeps {
  llm: LlmPort;
  /** `gen_ai.provider.name` for metered calls: "demo" or "gcp.gemini". */
  llmProvider: string;
  reviews: ReviewRepository;
  meter: MeterPort;
  now(): Date;
  newId(): string;
}

export interface OperationsInput {
  chatText: string;
  sheetCsv: string;
  /** `YYYY-MM-DD` used for overdue deliveries; defaults to `now()`'s UTC date. */
  today?: string;
}

const MODULE = "operations";

function parseInput(input: OperationsInput): { msgs: ChatMessage[]; rows: SheetRow[] } {
  try {
    const msgs = parseChatExport(input.chatText);
    const rows = parseSheetCsv(input.sheetCsv);
    if (msgs.length > 0 && rows.length > 0) return { msgs, rows };
  } catch {
    // The engine's parse errors carry Spanish copy for Bolete's UI; the API answers with the catalog.
  }
  throw new AppError("input.invalid");
}

/** `findOverdue` compares local calendar dates, so the day is built in local time. */
function localDay(isoDay: string): Date {
  const [y, m, d] = isoDay.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

/**
 * R5–R9: plan limit, parse, budget gate, contradictions via the LLM (metered), deterministic
 * findings, persist. The tenant comes only from `session`.
 */
export async function runOperationsReview(
  deps: OperationsDeps,
  session: Session,
  input: OperationsInput,
): Promise<OperationsReview> {
  const { tenantId } = session;
  const now = deps.now();
  const nowIso = now.toISOString();
  const dayStart = startOfUtcDay(now);
  const limits = PLANS[session.plan];

  const limitReached = () => new AppError("plan.limit_reached", { limit: limits.reviewsPerDay });
  // Early check spares the LLM call; saveWithinLimit below is the atomic guard.
  if ((await deps.reviews.countSince(tenantId, dayStart)) >= limits.reviewsPerDay) {
    throw limitReached();
  }

  const { msgs, rows } = parseInput(input);
  const promptId = promptIdForHeader(Object.keys(rows[0]?.raw ?? {}));

  let source: Review["source"];
  let fallbackReason: string | undefined;
  let contradictions: Contradiction[] = [];
  let costUsd = 0;
  let usedPrompt: string | null = promptId;

  if ((await deps.meter.spentSince(tenantId, dayStart)) >= limits.aiDailyBudgetUsd) {
    source = "sample";
    fallbackReason = "budget_exhausted";
    usedPrompt = null;
  } else {
    let demoMiss = false;
    let budgetHit = false;
    const metered: LlmPort = {
      classify: async (req) => {
        // S-2: hold a reserve atomically so concurrent reviews cannot overspend the day.
        const hold = await deps.meter.reserve(
          tenantId,
          nowIso,
          limits.aiCallReserveUsd,
          dayStart,
          limits.aiDailyBudgetUsd,
        );
        if (hold === null) {
          budgetHit = true;
          throw new Error("budget_exhausted");
        }
        let res;
        try {
          res = await deps.llm.classify(req);
        } catch (e) {
          await deps.meter.release(tenantId, hold);
          if (e instanceof DemoMissError) demoMiss = true;
          throw e;
        }
        const u = res.usage;
        const { costUsd: cost } = priceCall({
          model: u.model,
          tokensIn: u.tokensIn,
          tokensOut: u.tokensOut,
          at: nowIso,
          ...(u.costUsd !== undefined ? { costUsd: u.costUsd } : {}),
        });
        costUsd += cost;
        await deps.meter.settle(tenantId, hold, {
          ts: nowIso,
          "gen_ai.provider.name": deps.llmProvider,
          "gen_ai.operation.name": "chat",
          "gen_ai.request.model": u.model,
          "gen_ai.usage.input_tokens": u.tokensIn,
          "gen_ai.usage.output_tokens": u.tokensOut,
          "acervo.cost_usd": cost,
          "acervo.latency_ms": u.latencyMs,
        });
        return res;
      },
    };
    const res = await detectContradictions(
      findCandidates(msgs, rows),
      msgs,
      rows,
      metered,
      { items: [] },
      {
        promptId,
        promptHash: await hashPrompt(CONTRADICTION_PROMPTS[promptId]),
      },
    );
    source = res.source;
    contradictions = res.items;
    if (res.source === "sample") {
      fallbackReason = budgetHit ? "budget_exhausted" : demoMiss ? "demo_miss" : res.fallbackReason;
    }
  }

  const findings: OperationsFindings = {
    promptId: usedPrompt,
    contradictions,
    oversold: findOversold(rows),
    overdue: findOverdue(rows, msgs, localDay(input.today ?? nowIso.slice(0, 10))),
    openPromises: findOpenPromises(msgs),
  };
  const review: OperationsReview = {
    id: deps.newId(),
    tenantId,
    module: MODULE,
    createdAt: nowIso,
    source,
    ...(fallbackReason ? { fallbackReason } : {}),
    costUsd,
    counts: {
      contradictions: findings.contradictions.length,
      oversold: findings.oversold.length,
      overdue: findings.overdue.length,
      openPromises: findings.openPromises.length,
    },
    findings,
  };
  if (!(await deps.reviews.saveWithinLimit(tenantId, review, dayStart, limits.reviewsPerDay))) {
    throw limitReached();
  }
  return review;
}
