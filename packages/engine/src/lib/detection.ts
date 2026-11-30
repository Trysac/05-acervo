import {
  detectContradictions,
  findCandidates,
  hashPrompt,
  parseChatExport,
  parseSheetCsv,
  type ChatMessage,
  type LlmPort,
} from "@/engine";
import { CONTRADICTION_PROMPTS, promptIdForHeader } from "@/lib/prompts";
import type { Contradiction } from "@/data/ledger";
import { toUiItem } from "@/lib/to-ui";

/** How the answer was produced, shown in "Cómo lo revisé". No chat text, no keys. */
export type RunInfo = {
  model: string;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
  promptId: string;
  promptHash: string;
  messages: number;
  rows: number;
  pairs: number;
  /** R28: chat exports read in this review, when more than one. */
  chats?: number;
  /** R17: voice notes and photos read before detection, when Rosa opted in. */
  media?: {
    sent: number;
    read: number;
    /** R24: summed over the media calls; latency is the wall time of that step. */
    tokensIn?: number;
    tokensOut?: number;
    latencyMs?: number;
    /** R23: what was read, by chat line (first 200 characters). */
    lines?: { lineNo: number; via: "audio" | "image"; textEs: string }[];
  };
};

export type ExtraChat = { name: string; text: string };

export type UiLedger = {
  source: "live" | "sample";
  /** The first three, shown on day one. */
  items: Contradiction[];
  /** Found but held back so day one stays at three. */
  more?: Contradiction[];
  emptyMessage?: string;
  fallbackReason?: string;
  run?: RunInfo;
};

const sample = (reason: string): UiLedger => ({
  source: "sample",
  items: [],
  fallbackReason: reason,
});

/** Parse both files in the browser, send only candidate pairs to the LLM, fall back to sample data. */
export async function runDetection(
  chatText: string,
  csvText: string,
  llm: LlmPort,
  opts: {
    aliases?: Record<string, string>;
    /** R28: the first chat's file name and the other chats read in the same review. */
    chatName?: string;
    extraChats?: ExtraChat[];
  } = {},
): Promise<UiLedger> {
  const extra = opts.extraChats ?? [];
  let msgs: ChatMessage[], rows;
  const fileOf = new Map<string, string>();
  try {
    msgs = parseChatExport(chatText);
    if (extra.length > 0) {
      const first = opts.chatName || "1";
      for (const m of msgs) fileOf.set(m.id, first);
    }
    extra.forEach((c, i) => {
      if (msgs.length === 0) return;
      // The first chat keeps ids m<line>; the others are c<k>-m<line>, k from 2.
      for (const m of parseChatExport(c.text)) {
        const id = `c${i + 2}-${m.id}`;
        fileOf.set(id, c.name);
        msgs.push({ ...m, id });
      }
    });
    rows = parseSheetCsv(csvText);
  } catch {
    return sample("unreadable_files");
  }
  if (msgs.length === 0 || rows.length === 0) return sample("unreadable_files");

  const pairs = findCandidates(msgs, rows, { aliases: opts.aliases ?? {} });
  // R27: v2 also reports price and address when the sheet has those columns.
  const promptId = promptIdForHeader(Object.keys(rows[0]!.raw));
  const promptHash = await hashPrompt(CONTRADICTION_PROMPTS[promptId]);
  const res = await detectContradictions(
    pairs,
    msgs,
    rows,
    llm,
    { items: [] },
    { promptId, promptHash, timeoutMs: 30_000 },
  );
  if (res.source === "sample") return sample(res.fallbackReason ?? "error");
  const ui = res.items.map((c) => {
    const item = toUiItem(c);
    const file = fileOf.get(c.chat.messageId);
    return file ? { ...item, chat: { ...item.chat, file } } : item;
  });
  return {
    source: "live",
    items: ui.slice(0, res.shown),
    more: ui.slice(res.shown),
    ...(res.emptyMessageEs ? { emptyMessage: res.emptyMessageEs } : {}),
    run: {
      model: res.run.model,
      latencyMs: res.run.latencyMs,
      tokensIn: res.run.tokensIn,
      tokensOut: res.run.tokensOut,
      promptId: res.run.promptId,
      promptHash: res.run.promptHash,
      messages: msgs.filter((m) => m.kind === "text").length,
      rows: rows.length,
      pairs: pairs.length,
      ...(extra.length > 0 ? { chats: extra.length + 1 } : {}),
    },
  };
}
