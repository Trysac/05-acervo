import type { RunRecord, Usage } from "./types";

export async function hashPrompt(content: string | Uint8Array): Promise<string> {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface RunInput {
  promptId: string;
  promptHash: string;
  source: "live" | "sample";
  usage?: Usage;
  latencyMs?: number;
  fallbackReason?: string;
  startedAt?: string;
  runId?: string;
}

export function buildRunRecord(i: RunInput): RunRecord {
  const rec: RunRecord = {
    runId: i.runId ?? crypto.randomUUID(),
    startedAt: i.startedAt ?? new Date().toISOString(),
    promptId: i.promptId,
    promptHash: i.promptHash,
    model: i.usage?.model ?? "none",
    temperature: 0,
    tokensIn: i.usage?.tokensIn ?? 0,
    tokensOut: i.usage?.tokensOut ?? 0,
    costUsd: i.usage?.costUsd ?? null,
    latencyMs: i.usage?.latencyMs ?? i.latencyMs ?? 0,
    source: i.source,
  };
  if (i.fallbackReason) rec.fallbackReason = i.fallbackReason;
  return rec;
}

/** One JSON line for the append-only runs ledger. Never includes chat text. */
export function serializeRunRecord(r: RunRecord): string {
  return JSON.stringify(r) + "\n";
}
