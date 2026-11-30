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

/** Relative path → file content, in a stable order. */
export function buildPack(): Record<string, string> {
  const r = rng(SEED);
  const files: Record<string, string> = {};
  const users: Record<string, { userId: string; tenantId: string }> = {};
  const tenants: Record<string, TenantSpec> = {};
  for (const [i, t] of TENANTS.entries()) {
    users[`demo-${t.id}`] = { userId: `u-${pad(i + 1)}`, tenantId: t.id };
    tenants[t.id] = t;
    const { chat, sheet } = tenantFiles(r);
    files[`tenants/${t.id}/chat.txt`] = chat;
    files[`tenants/${t.id}/sheet.csv`] = sheet;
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
