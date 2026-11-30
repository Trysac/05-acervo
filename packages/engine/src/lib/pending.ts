/** Moved here from Bolete lib/app-state.ts (UI store not copied; ADR 0002). */
export type DecisionStatus = "pendiente" | "aprobado" | "descartado" | "asignado" | "pospuesto";

/** Items still awaiting a decision (no status, or explicitly pending). */
export function countPending(ids: string[], decisions: Record<string, DecisionStatus>, prefix: string) {
  return ids.filter((id) => (decisions[`${prefix}${id}`] ?? "pendiente") === "pendiente").length;
}
