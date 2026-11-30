import {
  findOpenPromises,
  findOverdue,
  type ChatMessage,
  type OpenPromise,
  type Overdue,
  type SheetRow,
} from "@/engine";
import type { Contradiction } from "@/data/ledger";
import { totalAtRisk } from "@/lib/money";

/** R33: what Bolete sees about one sheet client. */
export type ClientSummary = {
  name: string;
  rows: number;
  items: Contradiction[];
  promises: OpenPromise[];
  overdue: Overdue[];
  /** S/ at risk over the client's items; null when none has a price. */
  atRisk: number | null;
};

const norm = (s: string | undefined) => (s ?? "").toLowerCase().trim();

/** Items whose sheet row belongs to this client (case and spaces ignored). */
export const itemsOfClient = (items: Contradiction[], name: string) =>
  items.filter((i) => norm(i.sheet.cliente) === norm(name));

/**
 * One summary per sheet client, sorted by S/ at risk (highest first; clients without a figure
 * last, then by name). A promise belongs to a client when its author or quote names the client
 * or one of its nicknames.
 */
export function clientSummaries(args: {
  rows: SheetRow[];
  msgs: ChatMessage[];
  items: Contradiction[];
  today: Date;
  aliases: Record<string, string>;
}): ClientSummary[] {
  const { rows, msgs, items, today, aliases } = args;
  const names = [...new Set(rows.map((r) => r.client).filter((c): c is string => Boolean(c)))];
  const promises = findOpenPromises(msgs);
  const overdue = findOverdue(rows, msgs, today);
  const out = names.map((name): ClientSummary => {
    const own = items.length ? itemsOfClient(items, name) : [];
    const handles = [
      norm(name),
      ...Object.entries(aliases)
        .filter(([, c]) => norm(c) === norm(name))
        .map(([a]) => norm(a)),
    ];
    const names_ = (text: string) => handles.some((h) => h && norm(text).includes(h));
    return {
      name,
      rows: rows.filter((r) => r.client === name).length,
      items: own,
      promises: promises.filter((p) => names_(p.author) || names_(p.quote)),
      overdue: overdue.filter((o) => norm(o.client) === norm(name)),
      atRisk: totalAtRisk(own),
    };
  });
  return out.sort(
    (a, b) => (b.atRisk ?? -1) - (a.atRisk ?? -1) || a.name.localeCompare(b.name, "es"),
  );
}
