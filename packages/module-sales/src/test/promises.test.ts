import { describe, expect, it } from "vitest";
import { parseChatExport } from "@acervo/engine";
import fixture from "../../evals/cobranza-labelled.json";
import { findPaymentPromises, parseLedgerCsv } from "../index";

const HEADER = "factura,cliente,monto,emitida,vence,pagado\n";
const OPEN_SUR = `${HEADER}F-1,Bodega Sur,10,2026-11-01,2026-12-30,0\n`;

function find(chat: string, ledger = fixture.ledger, today = fixture.today) {
  return findPaymentPromises(parseChatExport(chat), parseLedgerCsv(ledger), today);
}

describe("findPaymentPromises (M2-R3, M2-R4)", () => {
  it("finds the labelled promises with client, date and status", () => {
    const found = find(fixture.chat);
    expect(
      found.map(({ lineNo, client, promisedDate, status }) => ({
        lineNo,
        client,
        promisedDate,
        status,
      })),
    ).toEqual(fixture.promises);
  });

  it("cites the message id, line, author and the verbatim text", () => {
    expect(find("20/11/2026, 9:30 - Sur: Le pago el viernes sin falta.")).toEqual([
      {
        messageId: "m1",
        lineNo: 1,
        author: "Sur",
        client: "Bodega Sur",
        quote: "Le pago el viernes sin falta.",
        promisedDate: "2026-11-27",
        status: "broken",
      },
    ]);
  });

  it("links the client named in the text when the author is unknown", () => {
    const [p] = find("26/11/2026, 9:00 - Rosa: De parte de Bodega Kela, abono mañana.");
    expect(p).toMatchObject({ client: "Bodega Kela", promisedDate: "2026-11-27" });
  });

  // 25/11/2026 is a Wednesday.
  it.each([
    ["hoy", "Hoy le pago.", "2026-11-25"],
    ["mañana", "Mañana le pago.", "2026-11-26"],
    ["pasado mañana", "Le pago pasado mañana.", "2026-11-27"],
    ["a later weekday", "Le pago el sábado.", "2026-11-28"],
    ["the same weekday as next week", "Le pago el miércoles.", "2026-12-02"],
    ["a weekday without accent", "Le pago el miercoles.", "2026-12-02"],
    ["dd/mm", "Le pago el 03/12.", "2026-12-03"],
    ["an earlier d/m as next year", "Le pago el 3/1.", "2027-01-03"],
    ["dd/mm/yyyy", "Le pago el 03/12/2026.", "2026-12-03"],
  ])("resolves %s against the message date", (_name, text, date) => {
    const [p] = find(`25/11/2026, 9:00 - Bodega Sur: ${text}`, OPEN_SUR, "2026-11-25");
    expect(p?.promisedDate).toBe(date);
  });

  it("an impossible dd/mm leaves the promise undated", () => {
    const [p] = find("25/11/2026, 9:00 - Bodega Sur: Le pago el 31/02.", OPEN_SUR);
    expect(p).toMatchObject({ promisedDate: null, status: "undated" });
  });

  it.each([
    ["a noun after a determiner", "Ya hice el pago."],
    ["a reminder from the business", "Les recordamos su pago pendiente."],
    ["a question", "¿Le pago mañana?"],
    ["no payment verb", "Mañana paso por la tienda."],
    ["a verb inside another word", "Vi una pagoda cerca."],
  ])("ignores %s", (_name, text) => {
    expect(find(`25/11/2026, 9:00 - Bodega Sur: ${text}`)).toEqual([]);
  });

  it("ignores media, deleted and system messages", () => {
    const chat =
      '25/11/2026, 9:00 - Lura creó el grupo "Le pago mañana"\n' +
      "25/11/2026, 9:01 - Bodega Sur: <Multimedia omitido>\n" +
      "25/11/2026, 9:02 - Bodega Sur: Se eliminó este mensaje.\n";
    expect(find(chat)).toEqual([]);
  });

  it("a promise dated today is pending, not broken", () => {
    const [p] = find("29/11/2026, 9:00 - Bodega Sur: Hoy le pago.");
    expect(p?.status).toBe("pending");
  });

  it("an unknown client is never settled", () => {
    const [p] = find("25/11/2026, 9:00 - Kevo: Le pago el 01/12.");
    expect(p).toMatchObject({ client: null, status: "pending" });
  });
});
