import type { CandidatePair, ChatMessage, SheetRow } from "./types";

export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim();
}

function singular(tok: string): string {
  if (tok.length > 3 && tok.endsWith("s")) return tok.slice(0, -1);
  return tok;
}

const tokens = (s: string) => normalize(s).split(" ").filter(Boolean).map(singular);

function hasPhrase(hayTokens: string[], needle: string[]): boolean {
  if (needle.length === 0) return false;
  for (let i = 0; i + needle.length <= hayTokens.length; i++) {
    if (needle.every((t, j) => hayTokens[i + j] === t)) return true;
  }
  return false;
}

export function findCandidates(
  msgs: ChatMessage[],
  rows: SheetRow[],
  /** R26: aliases maps a nickname ("Sur") to a client name in the sheet ("Bodega Sur"). */
  opts: { max?: number; aliases?: Record<string, string> } = {},
): CandidatePair[] {
  const max = opts.max ?? 40;
  const aliases = Object.entries(opts.aliases ?? {}).filter(([a]) => tokens(a).length > 0);
  const prepared = rows.map((r) => {
    const sig = tokens(r.product).filter((t) => t.length >= 4 && !/\d/.test(t));
    const client = r.client ? tokens(r.client) : [];
    const key = client.join(" ");
    const names: { toks: string[]; alias?: string }[] = client.length ? [{ toks: client }] : [];
    for (const [a, target] of aliases) {
      if (key && tokens(target).join(" ") === key) {
        names.push({ toks: tokens(a), alias: `${a.trim()} = ${r.client!.trim()}` });
      }
    }
    return { r, sku: tokens(r.sku), sig, need: Math.ceil(sig.length / 2), names };
  });
  const ordered = msgs
    .filter((m) => m.kind === "text")
    .slice()
    .sort((a, b) => (a.ts === b.ts ? b.lineNo - a.lineNo : a.ts < b.ts ? 1 : -1));
  const out: CandidatePair[] = [];
  for (const m of ordered) {
    const toks = tokens(m.text);
    const by = tokens(m.author);
    const alt = new Set(
      toks.concat(toks.filter((t) => t.endsWith("e")).map((t) => t.slice(0, -1))),
    );
    for (const p of prepared) {
      let matchedOn: CandidatePair["matchedOn"] | null = null;
      let alias: string | undefined;
      if (p.sku.join("").length >= 2 && hasPhrase(toks, p.sku)) matchedOn = "sku";
      else if (p.sig.length > 0 && p.sig.filter((t) => alt.has(t)).length >= p.need)
        matchedOn = "product";
      else {
        // The text names the client, or the author is the client (by name or alias).
        const hit = p.names.find((n) => hasPhrase(toks, n.toks) || hasPhrase(by, n.toks));
        if (hit) {
          matchedOn = "client";
          alias = hit.alias;
        }
      }
      if (matchedOn) {
        out.push({ messageId: m.id, rowNo: p.r.rowNo, matchedOn, ...(alias ? { alias } : {}) });
        if (out.length >= max) return out;
      }
    }
  }
  return out;
}
