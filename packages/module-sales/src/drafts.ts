import { t, type Locale, type Reminder } from "@acervo/core";
import type { Debtor } from "./ledger";
import type { PaymentPromise } from "./promises";

/** A reminder before it is stored: the use case adds ids, tenant, review and status. */
export type ReminderDraft = Pick<
  Reminder,
  "client" | "balance" | "daysOverdue" | "rows" | "kind" | "locale" | "text"
>;

/** Intl locale per catalog locale; tenants bill in soles (ADR 0008). */
const INTL: Record<Locale, string> = { es: "es-PE", en: "en-US" };
const CURRENCY = "PEN";

export function formatMoney(locale: Locale, amount: number): string {
  return new Intl.NumberFormat(INTL[locale], { style: "currency", currency: CURRENCY }).format(
    amount,
  );
}

export function formatDay(locale: Locale, isoDay: string): string {
  return new Intl.DateTimeFormat(INTL[locale], {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${isoDay}T00:00:00Z`));
}

/** M2-R5: one draft per debtor; a broken promise cites its latest broken date. */
export function draftReminders(
  debtors: Debtor[],
  promises: PaymentPromise[],
  locale: Locale,
): ReminderDraft[] {
  return debtors.map((d) => {
    const broken = promises
      .filter((p) => p.client === d.client && p.status === "broken" && p.promisedDate !== null)
      .map((p) => p.promisedDate as string)
      .sort();
    const latest = broken.at(-1);
    const params = {
      client: d.client,
      amount: formatMoney(locale, d.balance),
      days: d.daysOverdue,
    };
    const kind: ReminderDraft["kind"] = latest ? "broken_promise" : "overdue";
    const text = latest
      ? t(locale, "reminder.broken_promise", { ...params, date: formatDay(locale, latest) })
      : t(locale, "reminder.overdue", params);
    return {
      client: d.client,
      balance: d.balance,
      daysOverdue: d.daysOverdue,
      rows: [...d.rows],
      kind,
      locale,
      text,
    };
  });
}
