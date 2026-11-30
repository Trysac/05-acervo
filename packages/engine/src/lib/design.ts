import type { Confidence, Contradiction } from "@/data/ledger";
import { sourceNodes } from "@/data/onboarding";
import { formatDay } from "@/lib/dates";
import { totalAtRisk } from "@/lib/money";

/** Short chip for the kind of contradiction (ADR-003 D3). */
export function kindLabel(kind: Contradiction["kind"]): string {
  switch (kind) {
    case "stock_short":
      return "Stock corto";
    case "date_conflict":
      return "Fecha";
    case "qty_mismatch":
      return "Cantidad";
    case "price_mismatch":
      return "Precio";
    case "address_mismatch":
      return "Dirección";
  }
}

export type RowKind = "supplier" | "rule" | "owner";

/** Inicio row actions that match the row (ADR-003 D7). */
export function rowActions(kind: RowKind): [string, string, string] {
  const first =
    kind === "supplier" ? "Escribir al proveedor" : kind === "rule" ? "Reconfirmar" : "Aprobar";
  return [first, "Asignar", "Posponer"];
}

/** Read-only confidence label with a one-line reason (ADR-003 D7). */
export function confidenceReason(c: Confidence): string {
  switch (c) {
    case "verificado":
      return "El mensaje y la fila dicen cosas distintas sobre el mismo pedido.";
    case "supuesto":
      return "Lo deduje de lo que dice el chat; confírmalo antes de actuar.";
    case "no_revisado":
      return "No pude comparar este caso; míralo a mano.";
  }
}

export type KpiCounts = { promises: unknown[]; overdue: unknown[]; oversold: unknown[] };

/** Numbers for the KPI strip (ADR-003 D3). `atRisk` is null when no row has a price. */
export function kpis(items: Contradiction[], seen: KpiCounts) {
  return {
    atRisk: totalAtRisk(items),
    contradictions: items.length,
    promises: seen.promises.length,
    overdue: seen.overdue.length,
    oversold: seen.oversold.length,
  };
}

/** Dates in prose as "vie 27/11" (ADR-003 D7): replaces every ISO date inside a sentence. */
export const spanishDates = (text: string) =>
  text.replace(/[0-9]{4}-[0-9]{2}-[0-9]{2}/g, (d) => formatDay(d));

export const reglasTitle = (client: string) => `¿Cómo atiendo a ${client}?`;

export const promiseLine =
  "Cruzo tu chat de WhatsApp con tu planilla y te digo qué pedido va a fallar, con la línea y la fila.";

export const outcomeChips = ["contradicciones citadas", "S/ en riesgo", "borradores listos"];

/**
 * Which source nodes were actually uploaded (ADR-003 D8). Only the sheet and the one chat can be
 * uploaded today; the rest show as "Por conectar".
 */
export function connectedNodes(files: { chat: string; stock: string }): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const n of sourceNodes) {
    out[n.name] =
      n.name === "Pedidos" || n.name === "Stock"
        ? Boolean(files.stock)
        : n.name === "Reglas informales"
          ? Boolean(files.chat)
          : false;
  }
  return out;
}
