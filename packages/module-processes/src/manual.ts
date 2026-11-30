import { fold, type Procedure } from "./procedures";

/** One saved processes review, as the manual's history sees it. */
export interface HistoryEntry {
  reviewId: string;
  createdAt: string;
  procedures: Procedure[];
}

export type ProcedureStatus = "new" | "updated" | "unchanged";

export interface ManualEntry extends Procedure {
  version: number;
  status: ProcedureStatus;
  changes: { added: string[]; removed: string[] };
  /** The latest review that holds this procedure. */
  reviewId: string;
  updatedAt: string;
}

const norm = (text: string) => fold(text).replace(/\s+/gu, " ").trim();

const sameSteps = (a: string[], b: string[]) =>
  a.length === b.length && a.every((t, i) => t === b[i]);

/** M4-R4: the latest version of every procedure, folding `history` in save order; sorted by key. */
export function buildManual(history: HistoryEntry[]): ManualEntry[] {
  const manual = new Map<string, ManualEntry>();
  for (const { reviewId, createdAt, procedures } of history) {
    for (const { key, title, author, messageId, lineNo, steps, untranscribed } of procedures) {
      const texts = steps.map((s) => s.text);
      const prev = manual.get(key);
      let version = 1;
      let status: ProcedureStatus = "new";
      let changes = { added: texts, removed: [] as string[] };
      if (prev) {
        const before = prev.steps.map((s) => norm(s.text));
        const after = texts.map(norm);
        if (sameSteps(before, after)) {
          version = prev.version;
          status = "unchanged";
          changes = { added: [], removed: [] };
        } else {
          version = prev.version + 1;
          status = "updated";
          changes = {
            added: texts.filter((t) => !before.includes(norm(t))),
            removed: prev.steps.map((s) => s.text).filter((t) => !after.includes(norm(t))),
          };
        }
      }
      manual.set(key, {
        key,
        title,
        author,
        messageId,
        lineNo,
        steps,
        untranscribed,
        version,
        status,
        changes,
        reviewId,
        updatedAt: createdAt,
      });
    }
  }
  return [...manual.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
