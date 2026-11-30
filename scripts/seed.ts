// `make seed`: writes the synthetic `packs/distribuidora` tenants. Fixed seed, so two runs are
// byte-identical (SPEC R12). Every name is built from syllables; no real people or businesses.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const SEED = 0x05ace5;
const PACK = "distribuidora";

/** mulberry32: tiny deterministic PRNG. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SYL = ["ka", "lo", "mi", "ra", "su", "te", "no", "vi", "da", "re", "pa", "lu"];
const PRODUCTS: [string, string, number][] = [
  ["ACE", "Aceite Vegetal 900ml", 8.5],
  ["ARR", "Arroz Extra 1kg", 4.2],
  ["AZU", "Azúcar Rubia 1kg", 3.9],
  ["DET", "Detergente en Polvo 3kg", 24.9],
  ["FID", "Fideo Spaghetti 500g", 2.6],
  ["LEC", "Leche Evaporada 400g", 3.4],
];

interface TenantSpec {
  id: string;
  plan: "free" | "pro";
  locale: "es" | "en";
}

const TENANTS: TenantSpec[] = [
  { id: "t-dist-01", plan: "free", locale: "es" },
  { id: "t-dist-02", plan: "pro", locale: "es" },
  { id: "t-dist-03", plan: "pro", locale: "en" },
];

function pick<T>(r: () => number, xs: readonly T[]): T {
  return xs[Math.floor(r() * xs.length)]!;
}

/** Fisher–Yates; `sort` with a random comparator is engine-dependent. */
function shuffle<T>(r: () => number, xs: readonly T[]): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function word(r: () => number, n: number): string {
  let w = "";
  for (let i = 0; i < n; i++) w += pick(r, SYL);
  return w[0]!.toUpperCase() + w.slice(1);
}

const pad = (n: number) => String(n).padStart(2, "0");

function tenantFiles(r: () => number): { chat: string; sheet: string } {
  const owner = word(r, 2);
  const staff = word(r, 3);
  const supplier = `${word(r, 2)} (Distribuidora ${word(r, 2)})`;
  const clients = [0, 1, 2].map(() => `Bodega ${word(r, 2)}`);
  const products = shuffle(r, PRODUCTS).slice(0, 4);

  const rows = products.map(([code, name, price], i) => {
    const sku = `${code}-${100 + Math.floor(r() * 900)}`;
    const stock = 5 + Math.floor(r() * 200);
    const order = 10 + Math.floor(r() * 80);
    const day = 26 + i;
    return {
      sku,
      name,
      stock,
      client: clients[i % clients.length]!,
      order,
      date: `2026-11-${pad(day)}`,
      price,
    };
  });

  const sheet = [
    "sku,producto,stock,cliente,pedido,fecha_entrega,precio",
    ...rows.map(
      (x) => `${x.sku},${x.name},${x.stock},${x.client},${x.order},${x.date},${x.price.toFixed(2)}`,
    ),
  ].join("\n");

  const lines = [
    `25/11/2026, 8:00 - ${owner} creó el grupo "Pedidos ${word(r, 2)}"`,
    `25/11/2026, 8:01 - ${owner} añadió a ${staff}`,
    `25/11/2026, 8:15 - ${staff}: Buenos días. Hoy salen las rutas 1 y 2 a las 10.`,
  ];
  let minute = 10;
  for (const x of rows) {
    const qty = x.order + Math.floor(r() * 3) * 10;
    lines.push(
      `25/11/2026, 9:${pad(minute)} - ${x.client}: Confirmo ${qty} unidades de ${x.sku} para el ${x.date.slice(8)}/11.`,
    );
    minute += 6;
    lines.push(`25/11/2026, 9:${pad(minute)} - ${owner}: Listo, se lo llevamos.`);
    minute += 4;
  }
  lines.push(
    `25/11/2026, 11:05 - ${supplier}: El ${rows[0]!.name} les llega el jueves en la tarde, no antes.`,
  );
  lines.push(`25/11/2026, 11:30 - ${staff}: Te confirmo mañana el precio del ${rows[1]!.sku}.`);
  return { chat: lines.join("\n") + "\n", sheet: sheet + "\n" };
}

/**
 * M2-R11: a ledger and a collections chat per tenant, drawn from their own PRNG so the
 * module 1 files above stay byte-identical.
 */
function salesFiles(r: () => number): { ledger: string; chat: string; clients: string[] } {
  const owner = word(r, 2);
  const clients = [0, 1, 2].map(() => `Bodega ${word(r, 2)}`);
  const amount = () => 120 + Math.floor(r() * 880) + Math.floor(r() * 100) / 100;
  const invoices = [
    { client: clients[0]!, issued: "2026-09-20", due: "2026-10-20", paid: 0 },
    { client: clients[0]!, issued: "2026-10-25", due: "2026-11-24", paid: 50 },
    { client: clients[1]!, issued: "2026-10-01", due: "2026-11-01", paid: 0 },
    { client: clients[2]!, issued: "2026-11-05", due: "2026-11-20", paid: -1 },
    { client: clients[2]!, issued: "2026-11-20", due: "2026-12-20", paid: 0 },
  ].map((x, i) => {
    const total = amount();
    const paid = x.paid < 0 ? total : x.paid;
    return { ...x, invoice: `F001-${pad(i + 1)}${100 + Math.floor(r() * 900)}`, total, paid };
  });
  const ledger = [
    "factura,cliente,monto,emitida,vence,pagado",
    ...invoices.map(
      (x) =>
        `${x.invoice},${x.client},${x.total.toFixed(2)},${x.issued},${x.due},${x.paid ? x.paid.toFixed(2) : ""}`,
    ),
  ].join("\n");
  const lines = [
    `18/11/2026, 9:00 - ${owner} creó el grupo "Cobranza ${word(r, 2)}"`,
    `18/11/2026, 9:05 - ${owner}: ${clients[0]}, ¿cuándo nos cancela la factura de octubre?`,
    `18/11/2026, 9:40 - ${clients[0]}: Le pago el 25/11 sin falta.`,
    `26/11/2026, 10:10 - ${owner}: ${clients[1]}, tiene un saldo vencido desde el 1 de noviembre.`,
    `26/11/2026, 10:30 - ${clients[1]}: Le deposito el 03/12, disculpe la demora.`,
    `27/11/2026, 16:20 - ${clients[2]}: Ya le transfiero lo de la factura, gracias.`,
  ];
  return { ledger: ledger + "\n", chat: lines.join("\n") + "\n", clients };
}

/**
 * M3-R9: stock sheet, 28 days of sales and a supplier chat per tenant, from their own PRNG so
 * the module 1 and 2 files stay byte-identical. The first two products run low and have a chat
 * quote; the rest are well stocked, and the last one has no sales.
 */
function purchasingFiles(r: () => number): { inventory: string; sales: string; chat: string } {
  const owner = word(r, 2);
  const suppliers = [0, 1].map(() => `${word(r, 2)} (Distribuidora ${word(r, 2)})`);
  const items = shuffle(r, PRODUCTS).map(([code, name], i) => {
    const rate = 1 + Math.floor(r() * 6);
    return {
      sku: `${code}-${100 + Math.floor(r() * 900)}`,
      name,
      rate: i === PRODUCTS.length - 1 ? 0 : rate,
      stock: i < 2 ? 2 * rate : 40 * rate,
      supplier: suppliers[i % 2]!,
      lead: 2 + Math.floor(r() * 5),
      lot: pick(r, [1, 6, 12]),
    };
  });
  const inventory = [
    "sku,producto,stock,proveedor,plazo_dias,lote",
    ...items.map((x) => `${x.sku},${x.name},${x.stock},${x.supplier},${x.lead},${x.lot}`),
  ].join("\n");
  const sales = ["fecha,sku,cantidad"];
  for (let day = 2; day <= 29; day += 3) {
    for (const x of items) {
      if (x.rate > 0)
        sales.push(`2026-11-${pad(day)},${x.sku},${3 * x.rate + Math.floor(r() * 3)}`);
    }
  }
  const [first, second] = items;
  const lines = [
    `24/11/2026, 8:00 - ${owner} creó el grupo "Proveedores ${word(r, 2)}"`,
    `24/11/2026, 9:10 - ${owner}: ¿Cuándo llega el ${second!.sku}?`,
    `27/11/2026, 10:15 - ${first!.supplier}: El ${first!.name} les llega en ${3 + Math.floor(r() * 5)} días, hay demora en planta.`,
    `27/11/2026, 11:40 - ${second!.supplier}: Les despachamos el ${second!.sku} el lunes.`,
    `27/11/2026, 12:05 - ${owner}: Gracias, quedamos atentos.`,
  ];
  return {
    inventory: inventory + "\n",
    sales: sales.join("\n") + "\n",
    chat: lines.join("\n") + "\n",
  };
}

/** M4-R9: an owner dictating two procedures, a voice note and an off-topic line between them. */
function processesFiles(r: () => number): string {
  const owner = word(r, 2);
  const helper = word(r, 2);
  const [first, second] = shuffle(r, PRODUCTS);
  const lines = [
    `25/11/2026, 7:30 - ${owner} creó el grupo "Tienda ${word(r, 2)}"`,
    `25/11/2026, 7:45 - ${owner}: Procedimiento: apertura de tienda`,
    `1. Abrir la reja y prender las luces`,
    `2. Revisar el stock de ${first![1]}`,
    `3. Contar el sencillo de la caja`,
    `25/11/2026, 7:47 - ${owner}: <Multimedia omitido>`,
    `25/11/2026, 7:50 - ${helper}: Ok, entendido`,
    `26/11/2026, 18:${pad(10 + Math.floor(r() * 40))} - ${owner}: Pasos para recibir un pedido de ${second![1]}:`,
    `Primero, contar los bultos frente al chofer`,
    `Luego, revisar la fecha de vencimiento`,
    `Finalmente, firmar la guía y guardarla en el archivador`,
    `26/11/2026, 18:55 - ${owner}: Gracias a todos`,
  ];
  return lines.join("\n") + "\n";
}

/**
 * M5-R10: questions over the tenant's own ledger.csv, one per shape, derived from its clients
 * so no PRNG draw is spent and the module 1–4 files stay byte-identical.
 */
function questionsFile(clients: string[]): string {
  const lines = [
    `¿Cuánto nos debe ${clients[0]}?`,
    `¿Cuánto le vendimos a ${clients[2]} en noviembre?`,
    `¿Cuántas facturas emitimos en octubre?`,
    `¿Cuántas facturas tiene ${clients[1]}?`,
  ];
  return lines.join("\n") + "\n";
}

/**
 * M6-R8: onboarding questions answered by the tenant's own procesos.txt. Constant, so no PRNG
 * draw is spent and the module 1–5 files stay byte-identical.
 */
function onboardingFile(): string {
  const lines = ["¿Cómo hago la apertura de la tienda?", "¿Qué reviso al recibir un pedido?"];
  return lines.join("\n") + "\n";
}

/** Relative path → file content, in a stable order. */
export function buildPack(): Record<string, string> {
  const r = rng(SEED);
  const rs = rng(SEED ^ 0x5a1e5);
  const rp = rng(SEED ^ 0xc0b2a5);
  const rq = rng(SEED ^ 0x9a5051);
  const files: Record<string, string> = {};
  const users: Record<
    string,
    { userId: string; tenantId: string; role?: "member"; areas?: string[] }
  > = {};
  const tenants: Record<string, TenantSpec> = {};
  for (const [i, t] of TENANTS.entries()) {
    users[`demo-${t.id}`] = { userId: `u-${pad(i + 1)}`, tenantId: t.id };
    // M7-R8: one seller per tenant who reaches only the sales area.
    users[`seller-${t.id}`] = {
      userId: `u-${pad(i + 1)}-seller`,
      tenantId: t.id,
      role: "member",
      areas: ["sales"],
    };
    tenants[t.id] = t;
    const { chat, sheet } = tenantFiles(r);
    files[`tenants/${t.id}/chat.txt`] = chat;
    files[`tenants/${t.id}/sheet.csv`] = sheet;
    const sales = salesFiles(rs);
    files[`tenants/${t.id}/ledger.csv`] = sales.ledger;
    files[`tenants/${t.id}/cobranza.txt`] = sales.chat;
    const purchasing = purchasingFiles(rp);
    files[`tenants/${t.id}/inventario.csv`] = purchasing.inventory;
    files[`tenants/${t.id}/ventas.csv`] = purchasing.sales;
    files[`tenants/${t.id}/proveedores.txt`] = purchasing.chat;
    files[`tenants/${t.id}/procesos.txt`] = processesFiles(rq);
    files[`tenants/${t.id}/preguntas.txt`] = questionsFile(sales.clients);
    files[`tenants/${t.id}/incorporacion.txt`] = onboardingFile();
  }
  files["tenants.json"] = JSON.stringify({ users, tenants }, null, 2) + "\n";
  return files;
}

export function writePack(root: string): string[] {
  const written: string[] = [];
  for (const [rel, content] of Object.entries(buildPack())) {
    const file = path.join(root, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content, "utf8");
    written.push(rel);
  }
  return written;
}

if (import.meta.main) {
  const root = path.resolve(import.meta.dirname, "..", "packs", PACK);
  for (const rel of writePack(root)) process.stdout.write(`packs/${PACK}/${rel}\n`);
}
