import { llmResponseSchema } from "./schema";
import { buildRunRecord } from "./run";
import type {
  CandidatePair,
  ChatMessage,
  ClassifyRequest,
  Contradiction,
  LedgerResult,
  LlmPort,
  SheetRow,
} from "./types";

export const EMPTY_MESSAGE_ES = "No encontré contradicciones entre este chat y esta planilla";
export const MAX_SHOWN = 3;

export class LlmHttpError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`);
    this.name = "LlmHttpError";
  }
}

export interface DetectOptions {
  promptId?: string;
  promptHash?: string;
  timeoutMs?: number;
}

const QUOTE_MAX = 400;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export async function detectContradictions(
  pairs: CandidatePair[],
  msgs: ChatMessage[],
  rows: SheetRow[],
  llm: LlmPort,
  fallback: { items: Contradiction[] },
  opts: DetectOptions = {},
): Promise<LedgerResult> {
  const promptId = opts.promptId ?? "contradiction-v1";
  const promptHash = opts.promptHash ?? "";
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const startedAt = new Date().toISOString();
  const t0 = Date.now();

  if (pairs.length === 0) {
    return {
      source: "live",
      items: [],
      shown: 0,
      emptyMessageEs: EMPTY_MESSAGE_ES,
      run: buildRunRecord({ promptId, promptHash, source: "live", startedAt, latencyMs: 0 }),
    };
  }

  const msgById = new Map(msgs.map((m) => [m.id, m]));
  const rowByNo = new Map(rows.map((r) => [r.rowNo, r]));
  const allowed = new Set(pairs.map((p) => `${p.messageId}|${p.rowNo}`));

  const req: ClassifyRequest = {
    promptId,
    promptHash,
    pairs: pairs.flatMap((p) => {
      const m = msgById.get(p.messageId);
      const r = rowByNo.get(p.rowNo);
      if (!m || !r) return [];
      return [
        {
          messageId: p.messageId,
          rowNo: p.rowNo,
          matchedOn: p.matchedOn,
          ...(p.alias ? { alias: p.alias } : {}),
          chat: { author: m.author, ts: m.ts, text: m.text },
          row: r.raw,
        },
      ];
    }),
  };

  const fail = (reason: string): LedgerResult => ({
    source: "sample",
    items: fallback.items,
    shown: Math.min(MAX_SHOWN, fallback.items.length),
    fallbackReason: reason,
    run: buildRunRecord({
      promptId,
      promptHash,
      source: "sample",
      fallbackReason: reason,
      startedAt,
      latencyMs: Date.now() - t0,
    }),
  });

  let res;
  try {
    res = await withTimeout(llm.classify(req), timeoutMs);
  } catch (e) {
    if (e instanceof LlmHttpError) return fail(`http_${e.status}`);
    if (e instanceof Error && e.message === "timeout") return fail("timeout");
    return fail("error");
  }

  let json: unknown;
  try {
    json = JSON.parse(res.text);
  } catch {
    return fail("invalid_json");
  }
  const parsed = llmResponseSchema.safeParse(json);
  if (!parsed.success) return fail("schema");

  const items: Contradiction[] = [];
  for (const c of parsed.data.contradictions) {
    const m = msgById.get(c.messageId);
    const r = rowByNo.get(c.rowNo);
    if (!allowed.has(`${c.messageId}|${c.rowNo}`) || !m || !r) return fail("wrong_citation");
    const item: Contradiction = {
      id: `c-${c.messageId}-${c.rowNo}`,
      kind: c.kind,
      summaryEs: c.summaryEs,
      chat: {
        messageId: m.id,
        lineNo: m.lineNo,
        quote: m.text.slice(0, QUOTE_MAX),
        author: m.author,
        ts: m.ts,
      },
      sheet: { rowNo: r.rowNo, columns: r.raw },
      confidence: c.confidence,
      missing: c.missing,
      tier: c.tier,
    };
    if (c.draftEs) item.draftEs = c.draftEs;
    items.push(item);
  }

  const run = buildRunRecord({ promptId, promptHash, source: "live", usage: res.usage, startedAt });
  const result: LedgerResult = {
    source: "live",
    items,
    shown: Math.min(MAX_SHOWN, items.length),
    run,
  };
  if (items.length === 0) result.emptyMessageEs = EMPTY_MESSAGE_ES;
  return result;
}
