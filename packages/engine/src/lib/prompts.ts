import v1 from "@/engine/contradiction-v1.md?raw";
import v2 from "@/engine/contradiction-v2.md?raw";

/** Versioned detection prompts by id. v1 stays as it was; v2 adds price and address (R27). */
export const CONTRADICTION_PROMPTS = {
  "contradiction-v1": v1,
  "contradiction-v2": v2,
} as const;

export type ContradictionPromptId = keyof typeof CONTRADICTION_PROMPTS;

export function contradictionPrompt(id: string): string | null {
  return Object.prototype.hasOwnProperty.call(CONTRADICTION_PROMPTS, id)
    ? CONTRADICTION_PROMPTS[id as ContradictionPromptId]
    : null;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** v2 when the sheet has a price or address column, else v1. */
export function promptIdForHeader(header: string[]): ContradictionPromptId {
  const cols = header.map(norm);
  const has = (...names: string[]) => cols.some((c) => names.includes(c));
  return has("precio", "precio_unitario", "price", "direccion", "address")
    ? "contradiction-v2"
    : "contradiction-v1";
}
