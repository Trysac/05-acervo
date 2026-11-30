import { z } from "zod";

export const llmItemSchema = z.object({
  messageId: z.string().min(1),
  rowNo: z.number().int().positive(),
  kind: z.enum([
    "stock_short",
    "date_conflict",
    "qty_mismatch",
    "price_mismatch",
    "address_mismatch",
    "other",
  ]),
  summaryEs: z.string().min(1).max(600),
  confidence: z.enum(["verificado", "supuesto", "no_pude_revisar"]),
  missing: z.array(z.string().max(200)).max(10),
  tier: z.enum(["gris", "azul", "rojo"]),
  draftEs: z.string().max(1200).optional(),
});

export const llmResponseSchema = z.object({
  contradictions: z.array(llmItemSchema).max(20),
});

export type LlmResponse = z.infer<typeof llmResponseSchema>;
