import type { Confidence, Contradiction } from "@/data/ledger";
import type { ClientRule } from "@/data/rules";
import { STALE_AFTER_DAYS } from "@/lib/rule-status";

/**
 * R43: Bolete's memory as an ai-brain-starter vault (MIT): Markdown notes with YAML frontmatter
 * in Meta/Facts, Meta/Exceptions, Meta/Decisions and CRM, so Mycelium can load it. Built in the
 * browser from what the review already shows; no LLM call, nothing is sent anywhere.
 */

export type VaultFile = { name: string; text: string };

const CONFIDENCE: Record<Confidence, number> = { verificado: 0.9, supuesto: 0.6, no_revisado: 0.3 };

/** YAML double-quoted scalar; JSON string escapes are valid YAML. */
const q = (s: string) => JSON.stringify(s);

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

type Source = { type: string; id: string };

function frontmatter(fields: [string, string | number][], sources: Source[], captured: string) {
  const lines = fields.map(([k, v]) => `${k}: ${v}`);
  lines.push("provenance:");
  for (const s of sources) {
    lines.push(
      `  - source_type: ${s.type}`,
      `    source_id: ${q(s.id)}`,
      `    captured_at: ${captured}`,
    );
  }
  return `---\n${lines.join("\n")}\n---\n`;
}

const where = (c: Contradiction) =>
  `chat${c.chat.file ? ` ${c.chat.file}` : ""} línea ${c.chat.line}`;

function fact(r: ClientRule, date: string): VaultFile {
  const fm = frontmatter(
    [
      ["type", "fact"],
      ["rule_id", r.id],
      ["claim", q(r.rule)],
      ["domain", r.boundTo],
      ["entity_ids", `[${q(slug(r.client))}]`],
      ["memory_class", "procedural"],
      ["owner", q(r.author)],
      ["last_verified", r.saidOn],
      ["freshness_days", STALE_AFTER_DAYS],
      ["source_count", 1],
      ["confidence", r.contradictedBy ? 0.5 : 0.8],
    ],
    [{ type: "whatsapp", id: `${r.channel} ${r.timestamp}` }],
    date,
  );
  const body = [
    `# ${r.client}: ${r.rule}`,
    "",
    `> ${r.quote}`,
    `> ${r.author}, ${r.channel}, ${r.timestamp}`,
    ...(r.contradictedBy
      ? [
          "",
          "Contradicha después:",
          "",
          `> ${r.contradictedBy.quote}`,
          `> ${r.contradictedBy.author}, ${r.contradictedBy.timestamp}`,
        ]
      : []),
    "",
    `Cliente: [[CRM/${slug(r.client)}]]`,
  ];
  return { name: `Meta/Facts/${r.id}.md`, text: fm + body.join("\n") + "\n" };
}

function exception(c: Contradiction, date: string): VaultFile {
  const fm = frontmatter(
    [
      ["type", "exception"],
      ["id", c.id],
      ["kind", c.kind],
      ["exception_summary", q(c.summary)],
      ["entity_ids", `[${q(slug(c.sheet.cliente))}]`],
      ["memory_class", "episodic"],
      ["confidence", CONFIDENCE[c.confidence]],
      ["source_count", 2],
      ["last_verified", date],
    ],
    [
      { type: "whatsapp", id: where(c) },
      { type: "manual", id: `planilla fila ${c.sheet.row}` },
    ],
    date,
  );
  const body = [
    `# ${c.summary}`,
    "",
    `> ${c.chat.quote}`,
    `> ${c.chat.author}, ${c.chat.timestamp}, ${where(c)}`,
    "",
    `Planilla fila ${c.sheet.row}: ${c.sheet.sku} ${c.sheet.producto}, stock ${c.sheet.stock}, pedido ${c.sheet.pedido}, entrega ${c.sheet.fecha_entrega}.`,
    "",
    `Chat dice ${c.conflict.chat}, la planilla dice ${c.conflict.sheet} (${c.conflict.sheetField}).`,
    ...(c.missing.length ? ["", `Falta saber: ${c.missing.join(", ")}.`] : []),
    "",
    "Borrador propuesto, espera aprobación:",
    "",
    `> ${c.draft}`,
    "",
    `Cliente: [[CRM/${slug(c.sheet.cliente)}]]`,
  ];
  return { name: `Meta/Exceptions/${c.id}.md`, text: fm + body.join("\n") + "\n" };
}

function decision(c: Contradiction, status: string, date: string): VaultFile {
  const fm = frontmatter(
    [
      ["type", "decision"],
      ["id", c.id],
      ["decision_date", date],
      ["stakes", c.tier === "rojo" ? "high" : "medium"],
      ["speed", "fast"],
      ["outcome", q(status)],
      ["approved_by", q("Rosa")],
      ["entity_ids", `[${q(slug(c.sheet.cliente))}]`],
      ["memory_class", "episodic"],
    ],
    [{ type: "manual", id: `Bolete pedido ${c.id}` }],
    date,
  );
  const body = [
    `# ${status === "aprobado" ? "Aprobado" : "Descartado"}: ${c.summary}`,
    "",
    `Contradicción: [[Meta/Exceptions/${c.id}]]`,
  ];
  return { name: `Meta/Decisions/${c.id}.md`, text: fm + body.join("\n") + "\n" };
}

function card(
  client: string,
  rules: ClientRule[],
  items: Contradiction[],
  date: string,
): VaultFile {
  const mine = rules.filter((r) => r.client === client);
  const open = items.filter((c) => c.sheet.cliente === client);
  const fm = [
    "---",
    `creationDate: ${date}`,
    "type: person",
    "relationship: cliente",
    `company: ${q(client)}`,
    "status: activo",
    `next_step: ${q(open.length ? "Resolver contradicciones abiertas" : "Sin pendientes")}`,
    `priority: ${open.length ? "alta" : "normal"}`,
    "---",
    "",
  ].join("\n");
  const body = [
    `# ${client}`,
    "",
    "## Reglas informales",
    ...(mine.length ? mine.map((r) => `- [[Meta/Facts/${r.id}]] ${r.rule}`) : ["- Ninguna"]),
    "",
    "## Contradicciones",
    ...(open.length
      ? open.map((c) => `- [[Meta/Exceptions/${c.id}]] ${c.summary}`)
      : ["- Ninguna"]),
  ];
  return { name: `CRM/${slug(client)}.md`, text: fm + body.join("\n") + "\n" };
}

type Counts = { facts: number; exceptions: number; decisions: number; crm: number };

function readme(live: boolean, date: string, counts: Counts): VaultFile {
  const text = [
    "# Memoria de Bolete para Mycelium",
    "",
    `Exportado el ${date}. ${live ? "Fuente: tus archivos." : "Datos de ejemplo de Distribuidora Andina, ficticios."}`,
    "",
    "Formato ai-brain-starter: cada nota lleva frontmatter YAML y su cita de origen (provenance).",
    "",
    `- Meta/Facts: ${counts.facts} reglas informales de clientes. Una regla con más de ${STALE_AFTER_DAYS} días sale como stale en RESOLVER.md y hay que reconfirmarla.`,
    `- Meta/Exceptions: ${counts.exceptions} contradicciones entre el chat y la planilla, con línea y fila.`,
    `- Meta/Decisions: ${counts.decisions} decisiones aprobadas o descartadas por una persona.`,
    `- CRM: ${counts.crm} fichas de cliente con enlaces a lo anterior.`,
    "",
    "Se armó en tu navegador. Bolete no envió nada a ningún servidor para exportar. La memoria es de la empresa.",
    "",
  ].join("\n");
  return { name: "README.md", text };
}

export function buildVault(input: {
  items: Contradiction[];
  rules: ClientRule[];
  decisions: Record<string, string>;
  date: string;
  live: boolean;
}): VaultFile[] {
  const { items, rules, decisions, date, live } = input;
  const facts = rules.map((r) => fact(r, date));
  const exceptions = items.map((c) => exception(c, date));
  const decided = items.flatMap((c) => {
    const s = decisions[`pedido:${c.id}`];
    return s === "aprobado" || s === "descartado" ? [decision(c, s, date)] : [];
  });
  const clients = [
    ...new Set([...rules.map((r) => r.client), ...items.map((c) => c.sheet.cliente)]),
  ];
  const crm = clients.map((c) => card(c, rules, items, date));
  const counts = {
    facts: facts.length,
    exceptions: exceptions.length,
    decisions: decided.length,
    crm: crm.length,
  };
  return [readme(live, date, counts), ...facts, ...exceptions, ...decided, ...crm];
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Store-only .zip (method 0) with UTF-8 names (flag bit 11). Enough for a few hundred notes. */
export function zipStore(files: VaultFile[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const DOS_DATE = ((2026 - 1980) << 9) | (11 << 5) | 28;
  const parts = files.map((f) => {
    const name = enc.encode(f.name);
    const data = enc.encode(f.text);
    return { name, data, crc: crc32(data) };
  });
  const localSize = parts.reduce((n, p) => n + 30 + p.name.length + p.data.length, 0);
  const centralSize = parts.reduce((n, p) => n + 46 + p.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const v = new DataView(out.buffer);
  let o = 0;
  const offsets: number[] = [];
  for (const p of parts) {
    offsets.push(o);
    v.setUint32(o, 0x04034b50, true);
    v.setUint16(o + 4, 20, true);
    v.setUint16(o + 6, 0x0800, true);
    v.setUint16(o + 8, 0, true);
    v.setUint16(o + 10, 0, true);
    v.setUint16(o + 12, DOS_DATE, true);
    v.setUint32(o + 14, p.crc, true);
    v.setUint32(o + 18, p.data.length, true);
    v.setUint32(o + 22, p.data.length, true);
    v.setUint16(o + 26, p.name.length, true);
    v.setUint16(o + 28, 0, true);
    out.set(p.name, o + 30);
    out.set(p.data, o + 30 + p.name.length);
    o += 30 + p.name.length + p.data.length;
  }
  const centralStart = o;
  parts.forEach((p, i) => {
    v.setUint32(o, 0x02014b50, true);
    v.setUint16(o + 4, 20, true);
    v.setUint16(o + 6, 20, true);
    v.setUint16(o + 8, 0x0800, true);
    v.setUint16(o + 10, 0, true);
    v.setUint16(o + 12, 0, true);
    v.setUint16(o + 14, DOS_DATE, true);
    v.setUint32(o + 16, p.crc, true);
    v.setUint32(o + 20, p.data.length, true);
    v.setUint32(o + 24, p.data.length, true);
    v.setUint16(o + 28, p.name.length, true);
    // extra, comment, disk, internal attrs stay 0; external attrs 0.
    v.setUint32(o + 42, offsets[i]!, true);
    out.set(p.name, o + 46);
    o += 46 + p.name.length;
  });
  v.setUint32(o, 0x06054b50, true);
  v.setUint16(o + 8, parts.length, true);
  v.setUint16(o + 10, parts.length, true);
  v.setUint32(o + 12, o - centralStart, true);
  v.setUint32(o + 16, centralStart, true);
  return out;
}
