import {
  detectContradictions,
  findCandidates,
  hashPrompt,
  parseChatExport,
  parseSheetCsv,
  type ClassifyRequest,
  type ClassifyResponse,
  type LlmPort,
} from "@acervo/engine";
import { CONTRADICTION_PROMPTS, promptIdForHeader } from "@acervo/engine/lib/prompts";
import andinaSeed from "../../engine/evals/cases/andina-seed.json";
import direccionDistinta from "../../engine/evals/cases/direccion-distinta.json";
import fechaSinPrecio from "../../engine/evals/cases/fecha-sin-precio.json";
import precioDistinto from "../../engine/evals/cases/precio-distinto.json";
import sinContradiccion from "../../engine/evals/cases/sin-contradiccion.json";
import andinaSeedV2 from "../../engine/evals/cassettes/andina-seed@contradiction-v2.json";
import direccionDistintaV2 from "../../engine/evals/cassettes/direccion-distinta@contradiction-v2.json";
import fechaSinPrecioV1 from "../../engine/evals/cassettes/fecha-sin-precio@contradiction-v1.json";
import precioDistintoV2 from "../../engine/evals/cassettes/precio-distinto@contradiction-v2.json";
import sinContradiccionV2 from "../../engine/evals/cassettes/sin-contradiccion@contradiction-v2.json";

export type Recording = Pick<ClassifyResponse, "text" | "usage">;

/** Thrown when no recording matches; the use case reports it as `fallbackReason: "demo_miss"`. */
export class DemoMissError extends Error {
  constructor(readonly key: string) {
    super(`demo_miss ${key}`);
    this.name = "DemoMissError";
  }
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value).sort())
      out[k] = canonical((value as Record<string, unknown>)[k]);
    return out;
  }
  return value;
}

/** SHA-256 hex of the request as canonical JSON (object keys sorted at every level). */
export async function requestKey(req: ClassifyRequest): Promise<string> {
  return hashPrompt(JSON.stringify(canonical(req)));
}

/** R6: answers from recordings keyed by `requestKey`; never calls a network. */
export class DemoLlm implements LlmPort {
  constructor(private readonly recordings: Record<string, Recording>) {}

  async classify(req: ClassifyRequest): Promise<ClassifyResponse> {
    const key = await requestKey(req);
    if (!Object.hasOwn(this.recordings, key)) throw new DemoMissError(key);
    const rec = this.recordings[key]!;
    return { text: rec.text, usage: { ...rec.usage } };
  }
}

interface EvalCase {
  id: string;
  chat: string;
  sheet: string;
}

const CASES: { c: EvalCase; promptId: string; cassette: Recording }[] = [
  { c: andinaSeed, promptId: "contradiction-v2", cassette: andinaSeedV2 },
  { c: direccionDistinta, promptId: "contradiction-v2", cassette: direccionDistintaV2 },
  { c: fechaSinPrecio, promptId: "contradiction-v1", cassette: fechaSinPrecioV1 },
  { c: precioDistinto, promptId: "contradiction-v2", cassette: precioDistintoV2 },
  { c: sinContradiccion, promptId: "contradiction-v2", cassette: sinContradiccionV2 },
];

/**
 * Recordings for every eval case: each case is run through the real pipeline with a capturing
 * LLM, and the request it would send is keyed to the case's cassette.
 */
export async function evalRecordings(): Promise<Record<string, Recording>> {
  const out: Record<string, Recording> = {};
  for (const { c, promptId, cassette } of CASES) {
    const msgs = parseChatExport(c.chat);
    const rows = parseSheetCsv(c.sheet);
    const chosen = promptIdForHeader(Object.keys(rows[0]?.raw ?? {}));
    if (chosen !== promptId)
      throw new Error(`eval case ${c.id} expects ${promptId}, header picks ${chosen}`);
    let captured: ClassifyRequest | null = null;
    const capture: LlmPort = {
      classify: async (req) => {
        captured = req;
        return { text: cassette.text, usage: cassette.usage };
      },
    };
    await detectContradictions(
      findCandidates(msgs, rows),
      msgs,
      rows,
      capture,
      { items: [] },
      {
        promptId,
        promptHash: await hashPrompt(CONTRADICTION_PROMPTS[chosen]),
      },
    );
    if (captured === null) throw new Error(`eval case ${c.id} sent no request`);
    out[await requestKey(captured)] = { text: cassette.text, usage: { ...cassette.usage } };
  }
  return out;
}
