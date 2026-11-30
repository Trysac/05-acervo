import { describe, expect, it } from "vitest";
import { AppError } from "@acervo/core";
import fixture from "../../evals/preguntas-labelled.json";
import { rulesEngine, type Answer } from "../index";

const ask = async (question: string, ledgerCsv = fixture.ledger, today = fixture.today) =>
  (await rulesEngine.answer({ question, ledgerCsv, today })).answer;

const answered = (a: Answer) => {
  if (a.status !== "answered") throw new Error(`unanswered: ${a.reason}`);
  return a;
};

describe("rulesEngine (M5-R2–R6)", () => {
  it("answers sales with the visible query, the header and the cited rows verbatim", async () => {
    const a = answered(await ask("¿Cuánto le vendimos a Bodega Sur en octubre?"));
    expect(a).toEqual({
      status: "answered",
      kind: "sales",
      value: 2050.5,
      sql: "SELECT SUM(monto) FROM ledger WHERE cliente = 'Bodega Sur' AND emitida BETWEEN '2026-10-01' AND '2026-10-31'",
      columns: ["factura", "cliente", "monto", "emitida", "vence", "pagado"],
      rows: [
        ["F001-00101", "Bodega Sur", "1200.00", "2026-10-03", "2026-11-02", "1200.00"],
        ["F001-00102", "Bodega Sur", "850.50", "2026-10-21", "2026-11-20", ""],
      ],
      citations: [
        { table: "ledger", rowNo: 2 },
        { table: "ledger", rowNo: 3 },
      ],
    });
  });

  it("states the balance and count filters in the query", async () => {
    expect(answered(await ask("¿Cuánto nos debe Bodega Sur?")).sql).toBe(
      "SELECT SUM(monto - pagado) FROM ledger WHERE cliente = 'Bodega Sur' AND monto - pagado > 0",
    );
    expect(answered(await ask("¿Cuántas facturas emitimos en octubre?")).sql).toBe(
      "SELECT COUNT(*) FROM ledger WHERE emitida BETWEEN '2026-10-01' AND '2026-10-31'",
    );
    expect(answered(await ask("¿Cuántas facturas tiene Bodega Sur?")).sql).toBe(
      "SELECT COUNT(*) FROM ledger WHERE cliente = 'Bodega Sur'",
    );
  });

  it("resolves a month with no year to the latest one not after today", async () => {
    const a = answered(await ask("¿Cuánto le vendimos a Bodega Sur en diciembre?"));
    expect(a.sql).toContain("BETWEEN '2025-12-01' AND '2025-12-31'");
    expect(a).toMatchObject({ value: 0, rows: [], citations: [] });
    expect(answered(await ask("¿Cuántas facturas emitimos en febrero de 2028?")).sql).toContain(
      "BETWEEN '2028-02-01' AND '2028-02-29'",
    );
    expect(answered(await ask("¿Cuántas facturas emitimos en setiembre?")).value).toBe(1);
  });

  it("reads an English, semicolon ledger and doubles quotes in the query", async () => {
    const ledger =
      "client;invoice;amount;issued;due;paid\nD'Ángelo;A-1;10.10;2026-11-01;2026-12-01;\n";
    const a = answered(await ask("cuanto nos debe d'angelo", ledger));
    expect(a).toMatchObject({
      value: 10.1,
      sql: "SELECT SUM(monto - pagado) FROM ledger WHERE cliente = 'D''Ángelo' AND monto - pagado > 0",
      columns: ["client", "invoice", "amount", "issued", "due", "paid"],
      rows: [["D'Ángelo", "A-1", "10.10", "2026-11-01", "2026-12-01", ""]],
    });
  });

  it.each([
    ["¿Cuánto nos debe Bodega Norte?", "unknown_client"],
    ["¿Cuánto le vendimos en octubre?", "unknown_client"],
    ["¿Quién es nuestro mejor cliente?", "unsupported_question"],
    ["", "unsupported_question"],
  ])("%j → unanswered %s, no number guessed", async (q, reason) => {
    expect(await ask(q)).toEqual({ status: "unanswered", reason });
  });

  it("reports a free rules call", async () => {
    const r = await rulesEngine.answer({
      question: "x",
      ledgerCsv: fixture.ledger,
      today: "2026-11-30",
    });
    expect(r.usage).toEqual({
      provider: "rules",
      model: "acervo-rules-1",
      tokensIn: 0,
      tokensOut: 0,
      latencyMs: 0,
    });
  });

  it("rejects an unreadable ledger with input.invalid", async () => {
    await expect(ask("¿Cuánto nos debe Bodega Sur?", "a,b\n1,2\n")).rejects.toMatchObject(
      new AppError("input.invalid"),
    );
  });
});
