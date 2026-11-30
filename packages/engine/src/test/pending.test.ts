import { describe, expect, it } from "vitest";
import { countPending } from "@/lib/pending";

describe("countPending", () => {
  const ids = ["a", "b", "c"];
  it("counts all items as pending with no decisions", () => {
    expect(countPending(ids, {}, "pedido:")).toBe(3);
  });
  it("excludes approved and discarded items, counts undone ones", () => {
    expect(countPending(ids, { "pedido:a": "aprobado", "pedido:b": "descartado", "pedido:c": "pendiente" }, "pedido:")).toBe(1);
  });
});
