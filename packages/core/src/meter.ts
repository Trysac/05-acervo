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
  /** This tenant's calls at or after `isoTs`, oldest first. */
  calls(tenantId: string, isoTs: string): Promise<GenAiCall[]>;
}

export class MemoryMeter implements MeterPort {
  private readonly rows: { tenantId: string; call: GenAiCall }[] = [];

  async record(tenantId: string, call: GenAiCall): Promise<void> {
    this.rows.push({ tenantId, call: { ...call } });
  }

  async spentSince(tenantId: string, isoTs: string): Promise<number> {
    return (await this.calls(tenantId, isoTs)).reduce((sum, c) => sum + c["acervo.cost_usd"], 0);
  }

  async calls(tenantId: string, isoTs: string): Promise<GenAiCall[]> {
    return this.rows
      .filter((r) => r.tenantId === tenantId && r.call.ts >= isoTs)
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
        "SELECT ts, provider, operation, model, input_tokens, output_tokens, cost_usd, latency_ms FROM genai_calls WHERE tenant_id = ? AND ts >= ? ORDER BY ts, id",
      )
      .bind(tenantId, isoTs)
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
}
