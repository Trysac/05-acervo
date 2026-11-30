import type { SqlDatabase } from "./sql";

/**
 * One model call, named after the OpenTelemetry GenAI semantic conventions
 * (`gen_ai.provider.name` replaced `gen_ai.system` in semconv 1.37). Cost and latency
 * have no semconv name yet, so they use the `acervo.` prefix.
 */
export interface GenAiCall {
  ts: string;
  "gen_ai.provider.name": string;
  "gen_ai.operation.name": string;
  "gen_ai.request.model": string;
  "gen_ai.usage.input_tokens": number;
  "gen_ai.usage.output_tokens": number;
  "acervo.cost_usd": number;
  "acervo.latency_ms": number;
}

export interface MeterPort {
  record(tenantId: string, call: GenAiCall): Promise<void>;
  /** Summed `acervo.cost_usd` of this tenant's calls at or after `isoTs`. */
  spentSince(tenantId: string, isoTs: string): Promise<number>;
  /** This tenant's calls at or after `isoTs`, oldest first. Holds are not calls. */
  calls(tenantId: string, isoTs: string): Promise<GenAiCall[]>;
  /**
   * S-2: atomically holds `reserveUsd` at `ts` when spend since `sinceIso` (holds included)
   * plus `reserveUsd` stays within `limitUsd`. Returns the hold id, or null when it would not.
   */
  reserve(
    tenantId: string,
    ts: string,
    reserveUsd: number,
    sinceIso: string,
    limitUsd: number,
  ): Promise<string | null>;
  /** Replaces this tenant's hold with the call's actual figures. */
  settle(tenantId: string, holdId: string, call: GenAiCall): Promise<void>;
  /**
   * Drops this tenant's hold when the call failed. A hold is a budget lock, not user
   * data, so it is removed outright (the soft-delete rule covers user data only).
   */
  release(tenantId: string, holdId: string): Promise<void>;
}

/** The `gen_ai.operation.name` a hold row carries until it is settled. */
export const HOLD_OPERATION = "acervo.hold";

function holdCall(ts: string, reserveUsd: number): GenAiCall {
  return {
    ts,
    "gen_ai.provider.name": "acervo",
    "gen_ai.operation.name": HOLD_OPERATION,
    "gen_ai.request.model": "",
    "gen_ai.usage.input_tokens": 0,
    "gen_ai.usage.output_tokens": 0,
    "acervo.cost_usd": reserveUsd,
    "acervo.latency_ms": 0,
  };
}

export class MemoryMeter implements MeterPort {
  private readonly rows: { id: string; tenantId: string; hold: boolean; call: GenAiCall }[] = [];
  private nextId = 0;

  async record(tenantId: string, call: GenAiCall): Promise<void> {
    this.rows.push({ id: String(++this.nextId), tenantId, hold: false, call: { ...call } });
  }

  async spentSince(tenantId: string, isoTs: string): Promise<number> {
    return this.spent(tenantId, isoTs);
  }

  private spent(tenantId: string, isoTs: string): number {
    let sum = 0;
    for (const r of this.rows)
      if (r.tenantId === tenantId && r.call.ts >= isoTs) sum += r.call["acervo.cost_usd"];
    return sum;
  }

  // No await between the sum and the push: on one event loop this is atomic.
  async reserve(
    tenantId: string,
    ts: string,
    reserveUsd: number,
    sinceIso: string,
    limitUsd: number,
  ): Promise<string | null> {
    if (this.spent(tenantId, sinceIso) + reserveUsd > limitUsd) return null;
    const id = String(++this.nextId);
    this.rows.push({ id, tenantId, hold: true, call: holdCall(ts, reserveUsd) });
    return id;
  }

  async settle(tenantId: string, holdId: string, call: GenAiCall): Promise<void> {
    const row = this.rows.find((r) => r.id === holdId && r.tenantId === tenantId && r.hold);
    if (row) Object.assign(row, { hold: false, call: { ...call } });
  }

  async release(tenantId: string, holdId: string): Promise<void> {
    const i = this.rows.findIndex((r) => r.id === holdId && r.tenantId === tenantId && r.hold);
    if (i >= 0) this.rows.splice(i, 1);
  }

  async calls(tenantId: string, isoTs: string): Promise<GenAiCall[]> {
    return this.rows
      .filter((r) => r.tenantId === tenantId && !r.hold && r.call.ts >= isoTs)
      .map((r) => ({ ...r.call }))
      .sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
  }
}

interface CallRow {
  ts: string;
  provider: string;
  operation: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  latency_ms: number;
}

export class SqlMeter implements MeterPort {
  constructor(private readonly db: SqlDatabase) {}

  async record(tenantId: string, c: GenAiCall): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO genai_calls (tenant_id, ts, provider, operation, model, input_tokens, output_tokens, cost_usd, latency_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        tenantId,
        c.ts,
        c["gen_ai.provider.name"],
        c["gen_ai.operation.name"],
        c["gen_ai.request.model"],
        c["gen_ai.usage.input_tokens"],
        c["gen_ai.usage.output_tokens"],
        c["acervo.cost_usd"],
        c["acervo.latency_ms"],
      )
      .run();
  }

  async spentSince(tenantId: string, isoTs: string): Promise<number> {
    const row = await this.db
      .prepare(
        "SELECT COALESCE(SUM(cost_usd), 0) AS usd FROM genai_calls WHERE tenant_id = ? AND ts >= ?",
      )
      .bind(tenantId, isoTs)
      .first<{ usd: number }>();
    return Number(row?.usd ?? 0);
  }

  async calls(tenantId: string, isoTs: string): Promise<GenAiCall[]> {
    const { results } = await this.db
      .prepare(
        "SELECT ts, provider, operation, model, input_tokens, output_tokens, cost_usd, latency_ms FROM genai_calls WHERE tenant_id = ? AND ts >= ? AND operation <> ? ORDER BY ts, id",
      )
      .bind(tenantId, isoTs, HOLD_OPERATION)
      .all<CallRow>();
    return results.map((r) => ({
      ts: r.ts,
      "gen_ai.provider.name": r.provider,
      "gen_ai.operation.name": r.operation,
      "gen_ai.request.model": r.model,
      "gen_ai.usage.input_tokens": Number(r.input_tokens),
      "gen_ai.usage.output_tokens": Number(r.output_tokens),
      "acervo.cost_usd": Number(r.cost_usd),
      "acervo.latency_ms": Number(r.latency_ms),
    }));
  }

  // One conditional INSERT: the sum and the hold are a single statement, so concurrent
  // requests cannot both pass the check (the pattern of saveWithinLimit).
  async reserve(
    tenantId: string,
    ts: string,
    reserveUsd: number,
    sinceIso: string,
    limitUsd: number,
  ): Promise<string | null> {
    const row = await this.db
      .prepare(
        "INSERT INTO genai_calls (tenant_id, ts, provider, operation, model, input_tokens, output_tokens, cost_usd, latency_ms) SELECT ?, ?, 'acervo', ?, '', 0, 0, ?, 0 WHERE (SELECT COALESCE(SUM(cost_usd), 0) FROM genai_calls WHERE tenant_id = ? AND ts >= ?) + ? <= ? RETURNING id",
      )
      .bind(tenantId, ts, HOLD_OPERATION, reserveUsd, tenantId, sinceIso, reserveUsd, limitUsd)
      .first<{ id: number }>();
    return row ? String(row.id) : null;
  }

  async settle(tenantId: string, holdId: string, c: GenAiCall): Promise<void> {
    await this.db
      .prepare(
        "UPDATE genai_calls SET ts = ?, provider = ?, operation = ?, model = ?, input_tokens = ?, output_tokens = ?, cost_usd = ?, latency_ms = ? WHERE id = ? AND tenant_id = ? AND operation = ?",
      )
      .bind(
        c.ts,
        c["gen_ai.provider.name"],
        c["gen_ai.operation.name"],
        c["gen_ai.request.model"],
        c["gen_ai.usage.input_tokens"],
        c["gen_ai.usage.output_tokens"],
        c["acervo.cost_usd"],
        c["acervo.latency_ms"],
        Number(holdId),
        tenantId,
        HOLD_OPERATION,
      )
      .run();
  }

  async release(tenantId: string, holdId: string): Promise<void> {
    await this.db
      .prepare("DELETE FROM genai_calls WHERE id = ? AND tenant_id = ? AND operation = ?")
      .bind(Number(holdId), tenantId, HOLD_OPERATION)
      .run();
  }
}
