import type { Procedure } from "./procedures";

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

/** M4-R4: the latest version of every procedure, folding `history` in save order; sorted by key. */
export function buildManual(_history: HistoryEntry[]): ManualEntry[] {
  throw new Error("not implemented");
}
