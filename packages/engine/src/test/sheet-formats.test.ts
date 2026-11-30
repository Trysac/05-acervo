import { describe, expect, it } from "vitest";
import { parseChatExport, parseSheetCsv } from "@/engine";

// R45: formats seen in real Peruvian stock sheets and chat exports. Fictional data only.
const one = (csv: string) => parseSheetCsv(csv)[0]!;

describe("stock numbers (R45)", () => {
  it("reads thousands separators as thousands and a single comma as decimals", () => {
    expect(one("SKU;Producto;Stock\nA1;Aceite;1.200").stock).toBe(1200);
    expect(one('sku,producto,stock\nA1,Aceite,"1,200"').stock).toBe(1200);
    expect(one("SKU;Producto;Stock\nA1;Aceite;2.500,50").stock).toBe(2500.5);
    expect(one("SKU;Producto;Stock\nA1;Aceite;1,5").stock).toBe(1.5);
    expect(one("sku,producto,stock\nA1,Aceite,1.5").stock).toBe(1.5);
    expect(one("sku,producto,stock\nA1,Aceite,40").stock).toBe(40);
  });

  it("drops a trailing unit instead of skipping the row", () => {
    const r = one("sku,producto,stock,cliente,pedido\nA1,Aceite,40 cajas,Bodega Sur,12 cjs");
    expect(r.stock).toBe(40);
    expect(r.ordered).toBe(12);
  });

  it("still skips a row whose stock is not a number", () => {
    expect(parseSheetCsv("sku,producto,stock\nA1,Aceite,consultar")).toEqual([]);
  });
});

describe("sheet headers (R45)", () => {
  it("matches common column names", () => {
    const r = one(
      "Código,Descripción,Stock actual,Cliente,Cantidad pedida,Fecha de entrega\nA1,Aceite,40,Bodega Sur,12,30/11/2026",
    );
    expect(r).toMatchObject({
      sku: "A1",
      product: "Aceite",
      stock: 40,
      client: "Bodega Sur",
      ordered: 12,
      promisedDate: "30/11/2026",
    });
    const s = one(
      "Cod.,Producto,Saldo,Razón social,Cant.,F. entrega\nA1,Aceite,40,Bodega Sur,12,30/11/2026",
    );
    expect(s).toMatchObject({
      sku: "A1",
      stock: 40,
      client: "Bodega Sur",
      ordered: 12,
      promisedDate: "30/11/2026",
    });
    expect(one("Item,Artículo,Disponible\nA1,Aceite,7")).toMatchObject({
      sku: "A1",
      product: "Aceite",
      stock: 7,
    });
  });

  it("does not take stock mínimo or the order number", () => {
    const r = one(
      "Nº pedido,SKU,Producto,Stock mínimo,Stock actual,Cantidad\n981,A1,Aceite,5,40,12",
    );
    expect(r.stock).toBe(40);
    expect(r.ordered).toBe(12);
  });

  it("skips look-alike columns: client code, minimum quantity, delivered", () => {
    const r = one(
      "Cód. cliente,Cod. producto,Producto,Stock,Cant. mínima,Cant. pedida,Entregado,Entrega\nC9,A1,Aceite,40,2,12,0,30/11/2026",
    );
    expect(r).toMatchObject({ sku: "A1", ordered: 12, promisedDate: "30/11/2026" });
  });
});

describe("chat system lines (R45)", () => {
  it("treats a line whose author holds quotes as a system message", () => {
    const m = parseChatExport(
      '26/11/2026, 09:10 - Rosa creó el grupo "Pedidos: Sur"\n26/11/2026, 09:11 - Juan: ok',
    );
    expect(m[0]).toMatchObject({ kind: "system", author: "" });
    expect(m[1]).toMatchObject({ kind: "text", author: "Juan", text: "ok" });
  });
});
