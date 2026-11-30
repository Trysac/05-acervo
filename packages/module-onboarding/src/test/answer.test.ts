import { describe, expect, it } from "vitest";
import { parseChatExport } from "@acervo/engine";
import { buildManual, extractProcedures, type ManualEntry } from "@acervo/module-processes";
import fixture from "../../evals/incorporacion-labelled.json";
import { answerOnboarding, stems } from "../index";

const manualOf = (chatText: string): ManualEntry[] =>
  buildManual([
    {
      reviewId: "p1",
      createdAt: "2026-11-24T15:00:00.000Z",
      procedures: extractProcedures(parseChatExport(chatText)),
    },
  ]);

const manual = manualOf(fixture.manualChat);
const team = parseChatExport(fixture.teamChat);

describe("stems (M6-R1)", () => {
  it("folds case and accents, drops short words and stop words, keeps 5 characters", () => {
    expect(stems("¿Cómo RECIBO los pedidos de Azúcar, Rubia?")).toEqual([
      "recib",
      "pedid",
      "azuca",
      "rubia",
    ]);
  });

  it("drops one final s before cutting, so singular and plural share a stem", () => {
    expect(stems("caja cajas billete billetes")).toEqual(["caja", "bille"]);
  });

  it("is distinct, in order, and splits on any non-letter or digit", () => {
    expect(stems("guía/guía-proveedor_2026 mañana tienda")).toEqual([
      "guia",
      "prove",
      "2026",
      "tiend",
    ]);
  });

  it("an empty or stop-word-only text has no stems", () => {
    expect(stems("")).toEqual([]);
    expect(stems("¿Cómo hago esto para todos?")).toEqual([]);
  });
});

describe("answerOnboarding (M6-R2, R3)", () => {
  it("answers with the procedure and its manual steps verbatim", () => {
    const a = answerOnboarding("¿Cómo se hace el cierre de caja?", manual, []);
    expect(a).toEqual({
      status: "answered",
      procedure: {
        key: "cierre-de-caja",
        title: "cierre de caja",
        version: 1,
        author: "Rosa",
        lineNo: 2,
      },
      steps: manual.find((e) => e.key === "cierre-de-caja")!.steps,
      cases: [],
    });
    if (a.status !== "answered") throw new Error("unanswered");
    expect(a.steps.map((s) => [s.lineNo, s.quote])).toEqual([
      [3, "1. Contar los billetes y monedas"],
      [4, "2. Anotar el total en la hoja de caja"],
      [5, "3. Comparar con el reporte del POS"],
      [6, "4. Guardar el dinero en la caja fuerte"],
    ]);
  });

  it("title stems weigh double: two step hits answer, one does not", () => {
    const two = answerOnboarding("¿Dónde guardo el dinero?", manual, []);
    expect(two.status === "answered" && two.procedure.key).toBe("cierre-de-caja");
    expect(answerOnboarding("¿Dónde dejo la basura?", manual, [])).toEqual({
      status: "unanswered",
      reason: "no_match",
    });
  });

  it("breaks a tie by key", () => {
    const a = answerOnboarding("¿Qué reviso en la caja?", manual, []);
    expect(a.status === "answered" && a.procedure.key).toBe("cierre-de-caja");
  });

  it("an empty manual is no_manual; a question with no stems is no_match", () => {
    expect(answerOnboarding("¿Cómo cierro la caja?", [], team)).toEqual({
      status: "unanswered",
      reason: "no_manual",
    });
    expect(answerOnboarding("¿Cómo hago esto?", manual, team)).toEqual({
      status: "unanswered",
      reason: "no_match",
    });
  });

  it("answers the latest version of an updated procedure", () => {
    const updated = buildManual([
      { reviewId: "p1", createdAt: "2026-11-24T15:00:00.000Z", procedures: manual },
      {
        reviewId: "p2",
        createdAt: "2026-11-25T15:00:00.000Z",
        procedures: extractProcedures(
          parseChatExport(
            "25/11/2026, 8:00 - Rosa: Instructivo de limpieza\n1. Barrer el piso\n2. Trapear con lejía\n",
          ),
        ),
      },
    ]);
    const a = answerOnboarding("¿Cómo limpio la tienda?", updated, []);
    if (a.status !== "answered") throw new Error("unanswered");
    expect(a.procedure).toMatchObject({ key: "limpieza", version: 2, lineNo: 1 });
    expect(a.steps.map((s) => s.text)).toEqual(["Barrer el piso", "Trapear con lejía"]);
  });
});

describe("real cases from the team chat (M6-R4)", () => {
  const casesOf = (question: string) => {
    const a = answerOnboarding(question, manual, team);
    if (a.status !== "answered") throw new Error("unanswered");
    return a.cases;
  };

  it("cites up to 3 messages by shared stems, then line, verbatim", () => {
    expect(casesOf("¿Qué hago al recibir mercadería?")).toEqual([
      {
        author: "Tito",
        messageId: team[0]!.id,
        lineNo: 1,
        quote: "Ayer conté las cajas del proveedor y faltaba una, firmé la guía con la observación",
      },
      {
        author: "Rosa",
        messageId: team[1]!.id,
        lineNo: 2,
        quote: "Bien Tito, siempre revisar la guía antes de firmar",
      },
      {
        author: "Tito",
        messageId: team[9]!.id,
        lineNo: 10,
        quote: "La fecha del proveedor salió mal en la guía",
      },
    ]);
  });

  it("skips procedure lines, media and messages sharing fewer than 2 stems", () => {
    // Line 7 ("1. Contar los billetes otra vez") shares 2 stems but is a step line.
    expect(casesOf("¿Cómo se hace el cierre de caja?").map((c) => c.lineNo)).toEqual([4, 3]);
    // Line 9 shares only "limpi".
    expect(casesOf("¿Cómo limpio la tienda?")).toEqual([]);
  });

  it("no chat → no cases", () => {
    const a = answerOnboarding("¿Cómo registro una devolución?", manual, []);
    expect(a.status === "answered" && a.cases).toEqual([]);
  });
});
