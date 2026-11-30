import { describe, expect, it } from "vitest";
import { parseChatExport } from "@acervo/engine";
import { extractProcedures, isProcedureLine } from "../index";

const chat = (...lines: string[]) => parseChatExport(lines.join("\n") + "\n");
const at = (min: number, who: string, text: string) =>
  `24/11/2026, 9:${String(min).padStart(2, "0")} - ${who}: ${text}`;

describe("procedure titles (M4-R1)", () => {
  it.each([
    ["Procedimiento: cierre de caja", "cierre de caja", "cierre-de-caja"],
    ["PROCESO de devoluciones", "devoluciones", "devoluciones"],
    ["Instructivo para limpieza.", "limpieza", "limpieza"],
    ["Pasos para recibir mercadería:", "recibir mercadería", "recibir-mercaderia"],
    ["proceso - Pedido al Proveedor", "Pedido al Proveedor", "pedido-al-proveedor"],
  ])("%s → title %s, key %s", (line, title, key) => {
    const [p] = extractProcedures(chat(at(0, "Rosa", line), at(1, "Rosa", "1. Hacerlo bien")));
    expect(p).toMatchObject({ title, key, author: "Rosa", messageId: "m1", lineNo: 1 });
  });

  it("ignores questions, empty titles and words that only start like a keyword", () => {
    const found = extractProcedures(
      chat(
        at(0, "Tito", "Procedimiento para pedir vacaciones?"),
        at(1, "Tito", "1. Pedirlo al jefe"),
        at(2, "Rosa", "Procedimiento:"),
        at(3, "Rosa", "1. Nada"),
        at(4, "Rosa", "Procesos varios del mes"),
        at(5, "Rosa", "1. Tampoco"),
      ),
    );
    expect(found).toEqual([]);
  });
});

describe("procedure steps (M4-R2)", () => {
  it("reads every step marker, keeps the line verbatim and cites its own chat line", () => {
    const [p] = extractProcedures(
      chat(
        at(0, "Lucía", "Pasos para recibir mercadería:"),
        "Paso 1: Revisar la guía",
        "2) Contar las cajas",
        "Ojo con los vencimientos",
        "3- Sellar la guía",
        at(1, "Lucía", "Luego, firmar la guía"),
        "4. Archivar la copia",
        at(2, "Lucía", "paso 5 avisar al almacén"),
        "Después ordenar el depósito",
        "Entonces revisar las fechas",
        "Finalmente cerrar la puerta",
        "Por ultimo apagar la luz",
        "Al final: dejar la llave",
        "Primero, segundo y tercero ya están",
      ),
    );
    expect(p!.steps.map((s) => [s.n, s.lineNo, s.messageId, s.text])).toEqual([
      [1, 2, "m1", "Revisar la guía"],
      [2, 3, "m1", "Contar las cajas"],
      [3, 5, "m1", "Sellar la guía"],
      [4, 6, "m6", "firmar la guía"],
      [5, 7, "m6", "Archivar la copia"],
      [6, 8, "m8", "avisar al almacén"],
      [7, 9, "m8", "ordenar el depósito"],
      [8, 10, "m8", "revisar las fechas"],
      [9, 11, "m8", "cerrar la puerta"],
      [10, 12, "m8", "apagar la luz"],
      [11, 13, "m8", "dejar la llave"],
      [12, 14, "m8", "segundo y tercero ya están"],
    ]);
    expect(p!.steps[0]!.quote).toBe("Paso 1: Revisar la guía");
    expect(p!.steps[3]!.quote).toBe("Luego, firmar la guía");
  });

  it("does not read numbers inside words or amounts as markers", () => {
    const found = extractProcedures(
      chat(
        at(0, "Rosa", "Procedimiento: mezcla"),
        "1.5 kilos de harina",
        "Primeros auxilios aparte",
        "Lueguito lo vemos",
        "10. Batir la masa",
      ),
    );
    expect(found[0]!.steps.map((s) => s.text)).toEqual(["Batir la masa"]);
  });
});

describe("procedure boundaries (M4-R3)", () => {
  it("skips other authors, system and deleted lines; closes at the author's next plain message", () => {
    const [p, ...rest] = extractProcedures(
      chat(
        at(0, "Rosa", "Procedimiento: cierre de caja"),
        "1. Contar el dinero",
        at(1, "Tito", "ok"),
        at(2, "Tito", "Se eliminó este mensaje"),
        at(3, "Rosa", "<audio omitido>"),
        at(4, "Rosa", "2. Anotar el total"),
        at(5, "Rosa", "Gracias equipo"),
        at(6, "Rosa", "3. Esto ya no es del cierre"),
      ),
    );
    expect(rest).toEqual([]);
    expect(p!.steps.map((s) => s.lineNo)).toEqual([2, 6]);
    expect(p!.untranscribed).toEqual([{ messageId: "m5", lineNo: 5 }]);
  });

  it("closes at the next title, by anyone", () => {
    const found = extractProcedures(
      chat(
        at(0, "Rosa", "Procedimiento: apertura"),
        "1. Abrir la reja",
        at(1, "Tito", "Instructivo de limpieza"),
        at(2, "Rosa", "2. Prender las luces"),
        at(3, "Tito", "Primero barrer"),
      ),
    );
    expect(found.map((p) => [p.key, p.steps.map((s) => s.text)])).toEqual([
      ["apertura", ["Abrir la reja"]],
      ["limpieza", ["barrer"]],
    ]);
  });

  it("drops procedures without steps and keeps the last of a repeated key, sorted by key", () => {
    const found = extractProcedures(
      chat(
        at(0, "Rosa", "Proceso de devoluciones"),
        at(1, "Rosa", "lo veo mañana"),
        at(2, "Rosa", "Procedimiento: cierre de caja"),
        "1. Contar",
        at(3, "Rosa", "Procedimiento: apertura"),
        "1. Abrir",
        at(4, "Rosa", "Procedimiento: Cierre de Caja"),
        "1. Contar dos veces",
      ),
    );
    expect(found.map((p) => [p.key, p.title, p.lineNo])).toEqual([
      ["apertura", "apertura", 5],
      ["cierre-de-caja", "Cierre de Caja", 7],
    ]);
  });
});

describe("isProcedureLine (M6-R4)", () => {
  it.each([
    ["Procedimiento: cierre de caja", true],
    ["Pasos para recibir mercadería:", true],
    ["1. Contar los billetes", true],
    ["Paso 2: Contar las cajas", true],
    ["Luego, firmar la guía", true],
    ["Procedimiento para pedir vacaciones?", false],
    ["Guarden el dinero en la caja fuerte", false],
    ["1.", false],
    ["", false],
  ])("%j → %s", (line, expected) => {
    expect(isProcedureLine(line)).toBe(expected);
  });
});
