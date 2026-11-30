// Shapes of the versioned contracts in /contracts. Pure types, no runtime.

export type Operation =
  "chat" | "generate_content" | "text_completion" | "embeddings" | "invoke_agent" | "session";
export type Outcome = "ok" | "error" | "blocked";

export interface Usage {
  /** Includes cached tokens, as in OTel GenAI `gen_ai.usage.input_tokens`. */
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
}

export interface PromptRef {
  id: string;
  version: string;
  hash: string;
}

export interface CallRecord {
  schema: "medidor.call.v1";
  id: string;
  ts: string;
  project: string;
  client: string | null;
  operation: Operation;
  provider: string;
  model: string;
  response_model: string | null;
  prompt: PromptRef | null;
  usage: Usage;
  cost_usd: number;
  pricing_verified_on: string | null;
  latency_ms: number;
  outcome: Outcome;
  error_type: string | null;
  tags?: Record<string, string>;
}

export interface PriceRow {
  valid_from: string;
  valid_to: string | null;
  input: number;
  output: number;
  cache_read: number | null;
  cache_write: number | null;
  tier?: { above_input_tokens: number; input: number; output: number };
  source: string;
  verified_on: string;
}

export interface PricingTable {
  schema: "medidor.pricing.v1";
  currency: "USD";
  unit: "per_1m_tokens";
  verified_on: string;
  stale_after_days: number;
  notes?: string[];
  models: Record<string, { provider: string; rows: PriceRow[] }>;
}

export type BudgetPeriod = "day" | "month" | "total";
export type BudgetState = "ok" | "warn" | "cut";

export interface Budget {
  id: string;
  project: string;
  client: string | null;
  period: BudgetPeriod;
  limit_usd: number;
  warn_ratio: number;
}

export interface BudgetsConfig {
  schema: "medidor.budgets.v1";
  utc_offset: string;
  budgets: Budget[];
}

export type Scorer =
  | { type: "exact" | "contains" | "regex"; value: string }
  | { type: "json_field"; field: string; value: string | number | boolean | null };

export interface EvalCase {
  id: string;
  input: string;
  scorer: Scorer;
}

export interface EvalSet {
  schema: "medidor.eval-set.v1";
  id: string;
  version: string;
  description?: string;
  threshold: number;
  cases: EvalCase[];
}

export interface RecordingEntry {
  model: string;
  prompt_hash: string | null;
  input: string;
  text: string;
  response_model: string | null;
  usage: Usage;
}

export interface Recordings {
  schema: "medidor.recordings.v1";
  /** True when the answers were written by a script, not captured from a live model. */
  synthetic: boolean;
  entries: RecordingEntry[];
}

export interface EvalCaseResult {
  id: string;
  pass: boolean;
  output: string | null;
  error: string | null;
}

export interface EvalResult {
  schema: "medidor.eval-result.v1";
  ts: string;
  set_id: string;
  set_version: string;
  prompt: PromptRef;
  provider: string;
  model: string;
  total: number;
  passed_cases: number;
  accuracy: number;
  threshold: number;
  passed: boolean;
  cases: EvalCaseResult[];
}
