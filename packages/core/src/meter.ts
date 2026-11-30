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
  async record(_t: string, _c: GenAiCall): Promise<void> {
    throw new Error("not implemented");
  }
  async spentSince(_t: string, _isoTs: string): Promise<number> {
    throw new Error("not implemented");
  }
  async calls(_t: string, _isoTs: string): Promise<GenAiCall[]> {
    throw new Error("not implemented");
  }
}

export class SqlMeter implements MeterPort {
  constructor(private readonly db: SqlDatabase) {}
  async record(_t: string, _c: GenAiCall): Promise<void> {
    void this.db;
    throw new Error("not implemented");
  }
  async spentSince(_t: string, _isoTs: string): Promise<number> {
    throw new Error("not implemented");
  }
  async calls(_t: string, _isoTs: string): Promise<GenAiCall[]> {
    throw new Error("not implemented");
  }
}
