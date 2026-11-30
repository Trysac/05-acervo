import { describe, expect, it } from "vitest";
import { CATALOGS, t } from "@acervo/core";
import { parseChatExport } from "@acervo/engine";
import fixture from "../../evals/cobranza-labelled.json";
import {
  draftReminders,
  findDebtors,
  findPaymentPromises,
  formatDay,
  formatMoney,
  parseLedgerCsv,
} from "../index";

const invoices = parseLedgerCsv(fixture.ledger);
const debtors = findDebtors(invoices, fixture.today);
const promises = findPaymentPromises(parseChatExport(fixture.chat), invoices, fixture.today);

describe("draftReminders (M2-R5)", () => {
  it("builds one draft per debtor, in debtor order", () => {
    const drafts = draftReminders(debtors, promises, "es");
    expect(drafts.map((d) => d.client)).toEqual(debtors.map((d) => d.client));
    for (const [i, d] of drafts.entries()) {
      expect(d).toMatchObject({
        balance: debtors[i]?.balance,
        daysOverdue: debtors[i]?.daysOverdue,
        rows: debtors[i]?.rows,
        locale: "es",
      });
    }
  });

  it("uses the broken-promise wording with the latest broken date", () => {
    const [sur] = draftReminders(debtors, promises, "es");
    expect(sur).toMatchObject({ client: "Bodega Sur", kind: "broken_promise" });
    expect(sur?.text).toBe(
      t("es", "reminder.broken_promise", {
        client: "Bodega Sur",
        amount: formatMoney("es", 350.5),
        days: 29,
        date: formatDay("es", "2026-11-27"),
      }),
    );
  });

  it("uses the overdue wording when there is no broken promise", () => {
    const drafts = draftReminders(debtors, promises, "en");
    const duna = drafts.find((d) => d.client === "Comercial Duna");
    expect(duna).toMatchObject({ kind: "overdue", locale: "en" });
    expect(duna?.text).toBe(
      t("en", "reminder.overdue", {
        client: "Comercial Duna",
        amount: formatMoney("en", 60),
        days: 75,
      }),
    );
  });

  it("formats money and days with Intl for the locale", () => {
    expect(formatMoney("es", 350.5)).toContain("350.50");
    expect(formatMoney("en", 1234.5)).toContain("1,234.50");
    expect(formatDay("en", "2026-11-27")).toMatch(/Nov/);
    expect(formatDay("es", "2026-11-27")).toMatch(/nov/);
  });

  it("fills every placeholder in both catalogs", () => {
    for (const locale of ["es", "en"] as const) {
      for (const d of draftReminders(debtors, promises, locale)) {
        expect(d.text).not.toMatch(/\{\w+\}/);
      }
      expect(CATALOGS[locale]["reminder.overdue"]).toBeDefined();
      expect(CATALOGS[locale]["reminder.broken_promise"]).toBeDefined();
    }
  });

  it("no debtors → no drafts", () => {
    expect(draftReminders([], promises, "es")).toEqual([]);
  });
});
