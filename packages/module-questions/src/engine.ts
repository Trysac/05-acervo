import { sheetDelimiter, splitRecords } from "@acervo/engine";
import { cents, parseLedgerCsv, type Invoice } from "@acervo/module-sales";

export type AnswerKind = "sales" | "balance" | "invoices";
export type UnansweredReason = "unknown_client" | "unsupported_question" | "budget_exhausted";

export interface Citation {
  table: "ledger";
  /** 1-based sheet row; the header is row 1. */
  rowNo: number;
}

export type Answer =
  | {
      status: "answered";
      kind: AnswerKind;
      value: number;
      /**
       * The query the number comes from, shown to the user. Display only (S-3): it is
       * never executed; the value is computed in code. Running it would need bound
       * parameters, not this quoted string.
       */
      sql: string;
      /** The ledger header as written. */
      columns: string[];
      /** The cited rows verbatim, in citation order. */
      rows: string[][];
      citations: Citation[];
    }
  | { status: "unanswered"; reason: UnansweredReason };

export interface EngineUsage {
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  /** The provider's own reported cost, when it gives one. */
  costUsd?: number;
}

export interface EngineRequest {
  question: string;
  ledgerCsv: string;
  /** ISO day that resolves months with no year. */
  today: string;
}

export interface EngineResult {
  answer: Answer;
  usage: EngineUsage;
}

/** M5-R2, ADR 0011: project 34's text-to-SQL engine replaces the adapter behind this port. */
export interface QuestionEnginePort {
  answer(req: EngineRequest): Promise<EngineResult>;
}

const MONTHS: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};
const MONTH = new RegExp(
  `(?<![a-z0-9])(${Object.keys(MONTHS).join("|")})(?![a-z0-9])(?:\\s+(?:de|del)\\s+(\\d{4}))?`,
);
const WORD = /[a-z0-9]/;

const fold = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const quote = (s: string): string => `'${s.replace(/'/g, "''")}'`;
const pad = (n: number): string => String(n).padStart(2, "0");

function shape(q: string): AnswerKind | null {
  if (/(?<![a-z0-9])cuantas\s+facturas(?![a-z0-9])/.test(q)) return "invoices";
  if (/cuanto.*debe/.test(q)) return "balance";
  if (/cuanto.*vend/.test(q)) return "sales";
  return null;
}

/** The ledger client named in the question, longest name first; returns the question without it. */
function findClient(q: string, invoices: Invoice[]): { client: string; rest: string } | null {
  const names = [...new Set(invoices.map((i) => i.client))].sort((a, b) => b.length - a.length);
  for (const name of names) {
    const f = fold(name);
    for (let at = q.indexOf(f); at >= 0; at = q.indexOf(f, at + 1)) {
      const before = q[at - 1] ?? " ";
      const after = q[at + f.length] ?? " ";
      if (!WORD.test(before) && !WORD.test(after)) {
        return { client: name, rest: `${q.slice(0, at)} ${q.slice(at + f.length)}` };
      }
    }
  }
  return null;
}

/** A month with no year is the latest one not after today. */
function findMonth(q: string, today: string): { from: string; to: string } | null {
  const m = MONTH.exec(q);
  if (!m) return null;
  const month = MONTHS[m[1]!]!;
  const [ty, tm] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const year = m[2] !== undefined ? Number(m[2]) : month <= tm ? ty : ty - 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(last)}` };
}

const USAGE: EngineUsage = {
  provider: "rules",
  model: "acervo-rules-1",
  tokensIn: 0,
  tokensOut: 0,
  latencyMs: 0,
};

function answerWith(req: EngineRequest): Answer {
  const invoices = parseLedgerCsv(req.ledgerCsv);
  const q = fold(req.question);
  const kind = shape(q);
  if (kind === null) return { status: "unanswered", reason: "unsupported_question" };

  const found = findClient(q, invoices);
  if (found === null && kind !== "invoices") {
    return { status: "unanswered", reason: "unknown_client" };
  }
  const month = kind === "balance" ? null : findMonth(found?.rest ?? q, req.today);

  const where: string[] = [];
  let hits = invoices;
  if (found) {
    where.push(`cliente = ${quote(found.client)}`);
    hits = hits.filter((i) => i.client === found.client);
  }
  if (month) {
    where.push(`emitida BETWEEN ${quote(month.from)} AND ${quote(month.to)}`);
    hits = hits.filter((i) => i.issued >= month.from && i.issued <= month.to);
  }

  let select: string;
  let value: number;
  if (kind === "balance") {
    where.push("monto - pagado > 0");
    hits = hits.filter((i) => cents(i.amount - i.paid) > 0);
    select = "SUM(monto - pagado)";
    value = cents(hits.reduce((s, i) => s + i.amount - i.paid, 0));
  } else if (kind === "sales") {
    select = "SUM(monto)";
    value = cents(hits.reduce((s, i) => s + i.amount, 0));
  } else {
    select = "COUNT(*)";
    value = hits.length;
  }

  const records = splitRecords(req.ledgerCsv, sheetDelimiter(req.ledgerCsv));
  const cited = [...hits].sort((a, b) => a.rowNo - b.rowNo);
  return {
    status: "answered",
    kind,
    value,
    sql: `SELECT ${select} FROM ledger${where.length ? ` WHERE ${where.join(" AND ")}` : ""}`,
    columns: records[0] ?? [],
    rows: cited.map((i) => records[i.rowNo - 1] ?? []),
    citations: cited.map((i) => ({ table: "ledger" as const, rowNo: i.rowNo })),
  };
}

/**
 * M5-R3–R6: three Spanish question shapes over the receivables ledger (module 2's format).
 * Anything else is unanswered, never guessed. An unreadable ledger throws input.invalid.
 */
export const rulesEngine: QuestionEnginePort = {
  answer: async (req) => ({ answer: answerWith(req), usage: { ...USAGE } }),
};
