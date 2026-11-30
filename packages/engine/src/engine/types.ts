export type MessageKind = "text" | "media" | "system" | "deleted";

export interface ChatMessage {
  id: string;
  lineNo: number;
  ts: string; // ISO, local time, no zone
  author: string;
  text: string;
  kind: MessageKind;
}

export interface SheetRow {
  rowNo: number; // 1-based, header = 1
  sku: string;
  product: string;
  stock: number;
  client?: string;
  ordered?: number;
  promisedDate?: string;
  raw: Record<string, string>;
}

export interface CandidatePair {
  messageId: string;
  rowNo: number;
  matchedOn: "sku" | "product" | "client";
  /** R26: the alias that made this match, e.g. "Sur = Bodega Sur". */
  alias?: string;
}

export type ContradictionKind =
  | "stock_short"
  | "date_conflict"
  | "qty_mismatch"
  | "price_mismatch"
  | "address_mismatch"
  | "other";
export type Confidence = "verificado" | "supuesto" | "no_pude_revisar";
export type Tier = "gris" | "azul" | "rojo";

export interface Contradiction {
  id: string;
  kind: ContradictionKind;
  summaryEs: string;
  chat: { messageId: string; lineNo: number; quote: string; author: string; ts: string };
  sheet: { rowNo: number; columns: Record<string, string> };
  confidence: Confidence;
  missing: string[];
  tier: Tier;
  draftEs?: string;
}

export interface Usage {
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  costUsd?: number;
}

export interface ClassifyRequest {
  promptId: string;
  promptHash: string;
  pairs: {
    messageId: string;
    rowNo: number;
    matchedOn: CandidatePair["matchedOn"];
    alias?: string;
    chat: { author: string; ts: string; text: string };
    row: Record<string, string>;
  }[];
}

export interface ClassifyResponse {
  text: string; // raw JSON text from the model
  usage: Usage;
}

export interface LlmPort {
  classify(req: ClassifyRequest): Promise<ClassifyResponse>;
}

export interface RunRecord {
  runId: string;
  startedAt: string;
  promptId: string;
  promptHash: string;
  model: string;
  temperature: 0;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  latencyMs: number;
  source: "live" | "sample";
  fallbackReason?: string;
}

export interface LedgerResult {
  source: "live" | "sample";
  items: Contradiction[]; // all kept; UI shows first 3
  shown: number;
  emptyMessageEs?: string;
  fallbackReason?: string;
  run: RunRecord;
}
