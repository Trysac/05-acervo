import type { RunInfo } from "@/lib/detection";

/**
 * R24: estimated cost of a review. USD per 1M tokens; output includes thinking tokens.
 * Source: ai.google.dev/gemini-api/docs/pricing, read 2026-11-28. Gemini 3.8 Flash is at its
 * introductory price until 2026-12-31 ($1.50 in, $7.50 out from 2027-01-01).
 */
export const PRICES: Record<string, { in: number; out: number }> = {
  "gemini-3.8-flash": { in: 0.75, out: 3.75 },
};

export function estimateUsd(model: string, tokensIn: number, tokensOut: number): number | null {
  const p = PRICES[model];
  return p ? (tokensIn * p.in + tokensOut * p.out) / 1_000_000 : null;
}

export type AskSpend = { tokensIn: number; tokensOut: number; latencyMs: number; calls: number };

/** Time, tokens and cost of detection plus media and question calls (same model). */
export function reviewSpend(run: RunInfo, ask: AskSpend | null) {
  const m = run.media;
  const tin = run.tokensIn + (m?.tokensIn ?? 0) + (ask?.tokensIn ?? 0);
  const tout = run.tokensOut + (m?.tokensOut ?? 0) + (ask?.tokensOut ?? 0);
  const ms = run.latencyMs + (m?.latencyMs ?? 0) + (ask?.latencyMs ?? 0);
  return { seconds: ms / 1000, tokens: tin + tout, usd: estimateUsd(run.model, tin, tout) };
}

export function formatUsd(usd: number): string {
  if (usd < 0.001) return "menos de US$ 0.001";
  return usd < 0.1 ? `US$ ${usd.toFixed(3)}` : `US$ ${usd.toFixed(2)}`;
}
