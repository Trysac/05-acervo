import {
  findOpenPromises,
  findOverdue,
  findOversold,
  parseChatExport,
  parseSheetCsv,
  type ChatMessage,
  type OpenPromise,
  type Overdue,
  type Oversold,
  type SheetRow,
} from "@/engine";

export type AlsoSeen = { promises: OpenPromise[]; overdue: Overdue[]; oversold: Oversold[] };

/** What Bolete sees without a model: promises, overdue rows and oversold SKUs (R14, R29, R30). */
export function alsoSeen(chat: string, stock: string, today: Date): AlsoSeen {
  let msgs: ChatMessage[], rows: SheetRow[];
  try {
    msgs = parseChatExport(chat);
  } catch {
    msgs = [];
  }
  try {
    rows = parseSheetCsv(stock);
  } catch {
    rows = [];
  }
  return {
    promises: findOpenPromises(msgs),
    overdue: findOverdue(rows, msgs, today),
    oversold: findOversold(rows),
  };
}
