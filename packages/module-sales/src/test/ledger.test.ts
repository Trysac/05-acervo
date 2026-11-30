import { describe, expect, it } from "vitest";
import { AppError } from "@acervo/core";
import fixture from "../../evals/cobranza-labelled.json";
import { findDebtors, parseLedgerCsv } from "../index";

const HEADER = "factura,cliente,monto,emitida,vence,pagado\n";

const code = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? e.code : "not-app-error";
  }
  return undefined;
};

describe("parseLedgerCsv (M2-R1)", () => {
  it("keeps 1-based row numbers with the header as row 1", () => {
    const rows = parseLedgerCsv(fixture.ledger);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toEqual({
      rowNo: 2,
      invoice: "F-001",
      client: "Bodega Sur",
      amount: 300,
      issued: "2026-10-01",
      due: "2026-10-31",
      paid: 100,
    });
    expect(rows[7]?.rowNo).toBe(9);
  });

  it("accepts the English header, semicolons, CRLF and an empty paid cell", () => {
    const rows = parseLedgerCsv(
      "invoice;client;amount;issued;due;paid\r\nI-1;Kiosk Mora;12.5;2026-11-01;2026-11-10;\r\n",
    );
    expect(rows).toEqual([
      {
        rowNo: 2,
        invoice: "I-1",
        client: "Kiosk Mora",
        amount: 12.5,
        issued: "2026-11-01",
        due: "2026-11-10",
        paid: 0,
      },
    ]);
  });

  it("skips blank lines without shifting row numbers", () => {
    const rows = parseLedgerCsv(`${HEADER}\nF-9,Bodega Sur,10,2026-11-01,2026-11-02,0\n`);
    expect(rows.map((r) => r.rowNo)).toEqual([3]);
  });

  it.each([
    [
      "a missing column",
      "factura,cliente,monto,emitida,vence\nF-1,Bodega Sur,10,2026-11-01,2026-11-02\n",
    ],
    ["a non-numeric amount", `${HEADER}F-1,Bodega Sur,diez,2026-11-01,2026-11-02,0\n`],
    ["a non-numeric paid", `${HEADER}F-1,Bodega Sur,10,2026-11-01,2026-11-02,x\n`],
    ["an impossible date", `${HEADER}F-1,Bodega Sur,10,2026-11-01,2026-02-30,0\n`],
    ["a non-ISO date", `${HEADER}F-1,Bodega Sur,10,01/11/2026,2026-11-02,0\n`],
    ["an empty client", `${HEADER}F-1,,10,2026-11-01,2026-11-02,0\n`],
    ["an empty text", ""],
  ])("rejects %s with input.invalid", (_name, csv) => {
    expect(code(() => parseLedgerCsv(csv))).toBe("input.invalid");
  });
});

describe("findDebtors (M2-R2)", () => {
  const invoices = parseLedgerCsv(fixture.ledger);

  it("sums the overdue balance per client with aging and cited rows", () => {
    expect(findDebtors(invoices, fixture.today)).toEqual([
      { client: "Bodega Sur", balance: 350.5, daysOverdue: 29, bucket: "1-30", rows: [2, 3] },
      { client: "Minimarket Lavi", balance: 80, daysOverdue: 101, bucket: "90+", rows: [4] },
      { client: "Comercial Duna", balance: 60, daysOverdue: 75, bucket: "61-90", rows: [8] },
      { client: "Bodega Kela", balance: 45, daysOverdue: 50, bucket: "31-60", rows: [7] },
    ]);
  });

  it("ignores paid invoices and invoices not yet due", () => {
    const clients = findDebtors(invoices, fixture.today).map((d) => d.client);
    expect(clients).not.toContain("Tienda Roma");
    expect(clients).not.toContain("Bodega Pino");
  });

  it("an invoice due today is not overdue yet", () => {
    const rows = parseLedgerCsv(`${HEADER}F-1,Bodega Sur,10,2026-11-01,2026-11-29,0\n`);
    expect(findDebtors(rows, "2026-11-29")).toEqual([]);
  });

  it("orders equal balances by client name and rounds to cents", () => {
    const rows = parseLedgerCsv(
      HEADER +
        "F-1,Bodega Zeta,0.1,2026-11-01,2026-11-28,0\n" +
        "F-2,Bodega Zeta,0.2,2026-11-01,2026-11-28,0\n" +
        "F-3,Bodega Alfa,0.3,2026-11-01,2026-10-30,0\n",
    );
    expect(findDebtors(rows, "2026-11-29")).toEqual([
      { client: "Bodega Alfa", balance: 0.3, daysOverdue: 30, bucket: "1-30", rows: [4] },
      { client: "Bodega Zeta", balance: 0.3, daysOverdue: 1, bucket: "1-30", rows: [2, 3] },
    ]);
  });

  it.each([
    [30, "1-30"],
    [31, "31-60"],
    [60, "31-60"],
    [61, "61-90"],
    [90, "61-90"],
    [91, "90+"],
  ])("%i days overdue falls in bucket %s", (days, bucket) => {
    const due = new Date(Date.UTC(2026, 10, 29) - days * 86_400_000).toISOString().slice(0, 10);
    const rows = parseLedgerCsv(`${HEADER}F-1,Bodega Sur,10,2026-01-01,${due},0\n`);
    expect(findDebtors(rows, "2026-11-29")[0]).toMatchObject({ daysOverdue: days, bucket });
  });
});
