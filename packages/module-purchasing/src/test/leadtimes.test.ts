import { describe, expect, it } from "vitest";
import { parseChatExport } from "@acervo/engine";
import fixture from "../../evals/compras-labelled.json";
import { findLeadTimeQuotes, parseInventoryCsv } from "../index";

const items = parseInventoryCsv(fixture.inventory);

/** One-line chat on 25/11/2026 (a Wednesday). */
const one = (text: string) =>
  findLeadTimeQuotes(parseChatExport(`25/11/2026, 10:00 - Kalo: ${text}\n`), items);

describe("findLeadTimeQuotes (M3-R3)", () => {
  it("cites line, author and verbatim text for each SKU a message names", () => {
    const quotes = findLeadTimeQuotes(parseChatExport(fixture.chat), items);
    expect(quotes.map((q) => [q.lineNo, q.sku, q.days])).toEqual(
      fixture.quotes.map((q) => [q.lineNo, q.sku, q.days]),
    );
    expect(quotes[0]).toMatchObject({
      lineNo: 2,
      author: "Kalo",
      sku: "ACE-101",
      quote: "El Aceite Vegetal 900ml les llega en 7 días.",
      days: 7,
    });
    expect(quotes[0]?.messageId).toEqual(expect.any(String));
  });

  it.each([
    ["en 5 días", 5],
    ["en un día", 1],
    ["en dos dias", 2],
    ["1 día", 1],
    ["una semana", 7],
    ["3 semanas", 21],
    ["mañana", 1],
    ["pasado mañana", 2],
    ["el viernes", 2],
    ["el miércoles", 7],
  ])("reads the delay %s", (delay, days) => {
    expect(one(`El ACE-101 llega ${delay}.`).map((q) => q.days)).toEqual([days]);
  });

  it.each([
    ["a question", "¿El ACE-101 llega en 5 días?"],
    ["no delivery verb", "Te confirmo mañana el precio del ACE-101."],
    ["no delay", "El ACE-101 llega pronto."],
    ["no SKU", "El aceite llega en 5 días."],
    ["a partial product name", "El Aceite Vegetal llega en 5 días."],
  ])("ignores %s", (_label, text) => {
    expect(one(text)).toEqual([]);
  });

  it("matches the product name ignoring case and accents", () => {
    expect(one("el PAPEL HIGIENICO X4 demora 4 dias").map((q) => q.sku)).toEqual(["PAP-707"]);
  });

  it("skips media and system lines", () => {
    const chat = '25/11/2026, 10:00 - Kalo creó el grupo "ACE-101 llega en 5 días"\n';
    expect(findLeadTimeQuotes(parseChatExport(chat), items)).toEqual([]);
  });
});
