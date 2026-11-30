import {
  detectContradictions,
  findCandidates,
  hashPrompt,
  parseChatExport,
  parseSheetCsv,
  type ClassifyResponse,
  type ContradictionKind,
  type LlmPort,
} from "@/engine";
import { CONTRADICTION_PROMPTS, promptIdForHeader } from "@/lib/prompts";

export type Expected = { kind: ContradictionKind; messageId: string; rowNo: number };

/** One fictional chat + sheet and the contradictions a careful reader would find. */
export type EvalCase = {
  id: string;
  /** "heldout" is never used to tune prompts; only the dev split gates the baseline. */
  split: "dev" | "heldout";
  chat: string;
  sheet: string;
  expected: Expected[];
};

/** A recorded model answer, keyed `<caseId>@<promptId>`. */
export type Cassette = { text: string; usage: ClassifyResponse["usage"]; recordedBy?: string };

export type Score = { tp: number; fp: number; fn: number; precision: number; recall: number };
export type CaseScore = Score & { id: string; split: EvalCase["split"]; promptId: string };
export type EvalReport = {
  cases: CaseScore[];
  /** Per prompt version, split into dev and held-out. */
  prompts: Record<string, { dev: Score; heldout: Score }>;
  /** Cassette keys that were needed and not found. */
  missing: string[];
};

const key = (e: Expected) => `${e.kind}|${e.messageId}|${e.rowNo}`;

function score(tp: number, fp: number, fn: number): Score {
  // With nothing expected and nothing reported, the answer is right.
  return {
    tp,
    fp,
    fn,
    precision: tp + fp === 0 ? 1 : tp / (tp + fp),
    recall: tp + fn === 0 ? 1 : tp / (tp + fn),
  };
}

/** Replays cassettes through the real pipeline (parse, candidates, detect). Never calls a model. */
export async function scoreEval(
  cases: EvalCase[],
  cassettes: Record<string, Cassette>,
): Promise<EvalReport> {
  const out: CaseScore[] = [];
  const missing: string[] = [];
  for (const c of cases) {
    const msgs = parseChatExport(c.chat);
    const rows = parseSheetCsv(c.sheet);
    const promptId = promptIdForHeader(Object.keys(rows[0]?.raw ?? {}));
    const cassette = cassettes[`${c.id}@${promptId}`];
    if (!cassette) {
      missing.push(`${c.id}@${promptId}`);
      continue;
    }
    const llm: LlmPort = { classify: async () => ({ text: cassette.text, usage: cassette.usage }) };
    const pairs = findCandidates(msgs, rows);
    const res = await detectContradictions(
      pairs,
      msgs,
      rows,
      llm,
      { items: [] },
      {
        promptId,
        promptHash: await hashPrompt(CONTRADICTION_PROMPTS[promptId]),
        timeoutMs: 30_000,
      },
    );
    const got = new Set(
      res.items.map((i) =>
        key({ kind: i.kind, messageId: i.chat.messageId, rowNo: i.sheet.rowNo }),
      ),
    );
    const want = new Set(c.expected.map(key));
    const tp = [...got].filter((k) => want.has(k)).length;
    out.push({ id: c.id, split: c.split, promptId, ...score(tp, got.size - tp, want.size - tp) });
  }
  const prompts: EvalReport["prompts"] = {};
  for (const id of new Set(out.map((o) => o.promptId))) {
    const sum = (split: EvalCase["split"]) => {
      const mine = out.filter((o) => o.promptId === id && o.split === split);
      return score(
        mine.reduce((n, o) => n + o.tp, 0),
        mine.reduce((n, o) => n + o.fp, 0),
        mine.reduce((n, o) => n + o.fn, 0),
      );
    };
    prompts[id] = { dev: sum("dev"), heldout: sum("heldout") };
  }
  return { cases: out, prompts, missing };
}
