export type Tier = "gris" | "azul" | "rojo";
export type Confidence = "verificado" | "supuesto" | "no_revisado";
export type SheetRow = {
  sku: string;
  producto: string;
  stock: number;
  cliente: string;
  pedido: number;
  fecha_entrega: string;
  /** Unit price in soles, when the sheet has a `precio` column (R15). */
  precio?: number;
  /** Client phone, when the sheet has one; used for the wa.me link (R16). */
  telefono?: string;
  /** Delivery address, when the sheet has a `direccion` column (R27). */
  direccion?: string;
};

export type Contradiction = {
  id: string;
  kind: "stock_short" | "date_conflict" | "qty_mismatch" | "price_mismatch" | "address_mismatch";
  tier: Tier;
  confidence: Confidence;
  summary: string;
  /** `file` names the chat export when one review read several (R28). */
  chat: { line: number; author: string; timestamp: string; quote: string; file?: string };
  sheet: { row: number } & SheetRow;
  conflict: { chat: string; sheet: string; sheetField: keyof SheetRow };
  missing: string[];
  draft: string;
};

export const ledger: Contradiction[] = [
  {
    id: "c-m11-2",
    kind: "stock_short",
    tier: "azul",
    confidence: "verificado",
    summary:
      "El chat confirma 40 cajas de aceite vegetal 900ml para Bodega Sur y la planilla tiene 12 en stock.",
    chat: {
      line: 11,
      author: "Celia",
      timestamp: "26/11 08:05",
      quote:
        "Bodega Sur tiene confirmadas sus 40 cajas de aceite vegetal 900ml para mañana viernes, sin falta.",
    },
    sheet: {
      row: 2,
      sku: "ACE-900",
      producto: "Aceite Vegetal 900ml",
      stock: 12,
      cliente: "Bodega Sur",
      pedido: 40,
      fecha_entrega: "2026-11-27",
      precio: 8.5,
    },
    conflict: { chat: "40", sheet: "12", sheetField: "stock" },
    missing: ["cantidad que llega el jueves"],
    draft:
      "Hola, te confirmamos 12 cajas de aceite vegetal mañana y el resto apenas llegue el proveedor. ¿Te parece bien?",
  },
  {
    id: "c-m13-3",
    kind: "date_conflict",
    tier: "azul",
    confidence: "verificado",
    summary:
      "Minimarket Los Pinos pidió el arroz extra antes del viernes y la planilla promete la entrega el 2026-11-30.",
    chat: {
      line: 13,
      author: "Minimarket Los Pinos",
      timestamp: "26/11 09:30",
      quote: "Necesito el arroz extra 1kg antes del viernes, por favor.",
    },
    sheet: {
      row: 3,
      sku: "ARR-1K",
      producto: "Arroz Extra 1kg",
      stock: 420,
      cliente: "Minimarket Los Pinos",
      pedido: 60,
      fecha_entrega: "2026-11-30",
      precio: 4.2,
    },
    conflict: { chat: "antes del viernes", sheet: "2026-11-30", sheetField: "fecha_entrega" },
    missing: [],
    draft:
      "Hola, revisamos tu pedido de arroz y la entrega figura para el lunes. ¿Podemos adelantar parte del pedido?",
  },
  {
    id: "c-m15-4",
    kind: "qty_mismatch",
    tier: "rojo",
    confidence: "supuesto",
    summary:
      "En el chat se acordaron 20 cajas de detergente con Tienda Rivera y el pedido dice 30.",
    chat: {
      line: 15,
      author: "Celia",
      timestamp: "26/11 10:10",
      quote:
        "Con Tienda Rivera quedamos en 20 cajas de detergente en polvo, no 30 como dice el pedido.",
    },
    sheet: {
      row: 4,
      sku: "DET-3K",
      producto: "Detergente en Polvo 3kg",
      stock: 55,
      cliente: "Tienda Rivera",
      pedido: 30,
      fecha_entrega: "2026-11-27",
      precio: 24.9,
    },
    conflict: { chat: "20", sheet: "30", sheetField: "pedido" },
    missing: ["precio unitario acordado"],
    draft:
      "Hola, confirmamos 20 cajas de detergente en polvo según lo acordado. Ajustaremos el pedido y la factura.",
  },
];

export const tierLabels: Record<Tier, string> = {
  gris: "Solo lectura",
  azul: "Se puede deshacer",
  rojo: "Necesita tu aprobación",
};

export const confidenceOptions: { value: Confidence; label: string }[] = [
  { value: "verificado", label: "Verificado" },
  { value: "supuesto", label: "Supuesto" },
  { value: "no_revisado", label: "No pude revisar" },
];
