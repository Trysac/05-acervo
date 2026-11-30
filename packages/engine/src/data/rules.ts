export type BoundTo = "cliente" | "producto" | "ruta";
export type ClientRule = {
  id: string;
  client: string;
  rule: string;
  boundTo: BoundTo;
  quote: string;
  author: string;
  channel: string;
  timestamp: string;
  saidOn: string;
  contradictedBy?: { quote: string; author: string; timestamp: string };
  reconfirmDraft?: string;
};

export const clients = ["Bodega Sur", "Minimarket Los Pinos", "Tienda Rivera"] as const;

export const rules: ClientRule[] = [
  {
    id: "r-bs-1",
    client: "Bodega Sur",
    rule: "Solo recibe antes de las 10 am",
    boundTo: "ruta",
    quote: "En Bodega Sur no reciben después de las 10, ya nos rebotaron dos veces",
    author: "Chofer Luis",
    channel: "WhatsApp choferes",
    timestamp: "02/11 07:12",
    saidOn: "2026-11-02",
  },
  {
    id: "r-bs-2",
    client: "Bodega Sur",
    rule: "No acepta reemplazos de marca",
    boundTo: "producto",
    quote: "No le mandes otra marca de aceite, lo devuelve",
    author: "Celia",
    channel: "WhatsApp pedidos",
    timestamp: "15/10 16:40",
    saidOn: "2026-10-15",
    contradictedBy: { quote: "Esta vez Bodega Sur aceptó la otra marca", author: "Celia", timestamp: "24/11 11:05" },
    reconfirmDraft:
      "Hola, queremos confirmar una preferencia: ¿podemos enviarte otra marca de aceite cuando falte la habitual, o prefieres que esperemos?",
  },
  {
    id: "r-lp-1",
    client: "Minimarket Los Pinos",
    rule: "Paga contra entrega",
    boundTo: "cliente",
    quote: "Los Pinos paga al recibir, no le des crédito",
    author: "Rosa",
    channel: "WhatsApp pedidos",
    timestamp: "20/11 09:15",
    saidOn: "2026-11-20",
  },
  {
    id: "r-lp-2",
    client: "Minimarket Los Pinos",
    rule: "Pide factura con RUC",
    boundTo: "cliente",
    quote: "Siempre factura con RUC para Los Pinos",
    author: "Celia",
    channel: "WhatsApp pedidos",
    timestamp: "14/09 10:02",
    saidOn: "2026-09-14",
    reconfirmDraft: "Hola, para tus próximas compras, ¿seguimos emitiendo la factura con tu RUC?",
  },
  {
    id: "r-tr-1",
    client: "Tienda Rivera",
    rule: "Pedido mínimo de 10 cajas",
    boundTo: "cliente",
    quote: "Con Rivera el mínimo son 10 cajas",
    author: "Rosa",
    channel: "WhatsApp clientes",
    timestamp: "05/11 12:30",
    saidOn: "2026-11-05",
  },
];
