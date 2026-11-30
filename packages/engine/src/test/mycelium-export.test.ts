import { describe, expect, it } from "vitest";
import { ledger } from "@/data/ledger";
import { rules } from "@/data/rules";
import { buildVault, crc32, zipStore } from "@/lib/mycelium-export";
import { entryText, zipEntries } from "@/lib/xlsx";

// Fictional data only (Distribuidora Andina). Format: ai-brain-starter vault (MIT).
const enc = new TextEncoder();

/** Splits "---\n<yaml>\n---\n<body>" and returns the frontmatter lines and the body. */
function note(text: string) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  expect(m, text.slice(0, 80)).not.toBeNull();
  return { fm: m![1]!, body: m![2]! };
}

const vault = (decisions: Record<string, string> = {}) =>
  buildVault({ items: ledger, rules, decisions, date: "2026-11-28", live: false });

describe("zipStore (R43)", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(enc.encode("123456789"))).toBe(0xcbf43926);
  });

  it("round-trips UTF-8 names and text through the zip reader", async () => {
    const files = [
      { name: "Meta/Facts/señal.md", text: "Bodega Sur: mañana, sí" },
      { name: "README.md", text: "Vault de Bolete" },
    ];
    const zip = zipStore(files);
    const entries = zipEntries(zip.buffer as ArrayBuffer);
    expect([...entries.keys()]).toEqual(files.map((f) => f.name));
    for (const f of files) expect(await entryText(entries.get(f.name)!)).toBe(f.text);
  });
});

describe("buildVault (R43)", () => {
  it("writes one fact per rule, one exception per item, a CRM card per client and a README", () => {
    const files = vault();
    const names = files.map((f) => f.name);
    expect(names).toContain("README.md");
    expect(names.filter((n) => n.startsWith("Meta/Facts/"))).toHaveLength(rules.length);
    expect(names.filter((n) => n.startsWith("Meta/Exceptions/"))).toHaveLength(ledger.length);
    const clients = new Set([...rules.map((r) => r.client), ...ledger.map((c) => c.sheet.cliente)]);
    expect(names.filter((n) => n.startsWith("CRM/"))).toHaveLength(clients.size);
    expect(names.filter((n) => n.startsWith("Meta/Decisions/"))).toHaveLength(0);
    for (const f of files) {
      expect(f.name).toMatch(/^[\w./-]+\.md$/);
      if (f.name !== "README.md") expect(note(f.text).fm).toMatch(/^type: /m);
    }
  });

  it("keeps the rule's quote and dates so the resolver can mark it stale", () => {
    const r = rules[0]!;
    const f = vault().find((x) => x.name === `Meta/Facts/${r.id}.md`)!;
    const { fm, body } = note(f.text);
    expect(fm).toContain("type: fact");
    expect(fm).toContain(`rule_id: ${r.id}`);
    expect(fm).toContain(`claim: ${JSON.stringify(r.rule)}`);
    expect(fm).toContain(`last_verified: ${r.saidOn}`);
    expect(fm).toContain("freshness_days: 60");
    expect(fm).toContain("source_type: whatsapp");
    expect(body).toContain(r.quote);
  });

  it("cites the chat line and the sheet row on every exception", () => {
    const c = ledger[0]!;
    const f = vault().find((x) => x.name === `Meta/Exceptions/${c.id}.md`)!;
    const { fm, body } = note(f.text);
    expect(fm).toContain("type: exception");
    expect(fm).toContain(`exception_summary: ${JSON.stringify(c.summary)}`);
    expect(fm).toContain("confidence: 0.9");
    expect(fm).toContain(`source_id: "chat línea ${c.chat.line}"`);
    expect(fm).toContain(`source_id: "planilla fila ${c.sheet.row}"`);
    expect(body).toContain(c.chat.quote);
    expect(body).toContain(`fila ${c.sheet.row}`);
  });

  it("writes a decision only for approved or discarded items", () => {
    const [a, b, d] = ledger;
    const files = vault({
      [`pedido:${a!.id}`]: "aprobado",
      [`pedido:${b!.id}`]: "pendiente",
      [`pedido:${d!.id}`]: "descartado",
    });
    const decisions = files.filter((f) => f.name.startsWith("Meta/Decisions/"));
    expect(decisions.map((f) => f.name).sort()).toEqual(
      [`Meta/Decisions/${a!.id}.md`, `Meta/Decisions/${d!.id}.md`].sort(),
    );
    const { fm } = note(decisions.find((f) => f.name.includes(a!.id))!.text);
    expect(fm).toContain("type: decision");
    expect(fm).toContain("decision_date: 2026-11-28");
    expect(fm).toContain('outcome: "aprobado"');
  });

  it("says in the README where the data came from and that nothing was sent", () => {
    const readme = vault().find((f) => f.name === "README.md")!.text;
    expect(readme).toContain("Datos de ejemplo");
    expect(readme).toMatch(/Meta\/Facts/);
    expect(readme).not.toMatch(/[!¡—]/);
    const live = buildVault({
      items: ledger,
      rules,
      decisions: {},
      date: "2026-11-28",
      live: true,
    });
    expect(live.find((f) => f.name === "README.md")!.text).toContain("tus archivos");
  });
});
