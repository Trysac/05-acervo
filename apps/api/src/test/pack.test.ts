import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { migrate } from "@acervo/core";
import { MIGRATIONS_DIR, nodeSqlite, readMigrations } from "@acervo/core/node";
import { parseChatExport, parseSheetCsv } from "@acervo/engine";
import { findDebtors, findPaymentPromises, parseLedgerCsv } from "@acervo/module-sales";
import { buildPack } from "../../../../scripts/seed.ts";
import { fakeAuth, sqlDeps, type FakeDirectory } from "../deps";
import { handle } from "../handler";

const PACK = path.resolve(import.meta.dirname, "../../../../packs/distribuidora");

describe("packs/distribuidora (R12)", () => {
  it("is deterministic and matches the committed files byte for byte", () => {
    const a = buildPack();
    expect(buildPack()).toEqual(a);
    for (const [rel, content] of Object.entries(a)) {
      expect(readFileSync(path.join(PACK, rel), "utf8"), rel).toBe(content);
    }
  });

  it("every tenant's chat and sheet parse, and its demo token reviews through the API", async () => {
    const files = buildPack();
    const dir = JSON.parse(files["tenants.json"]!) as FakeDirectory;
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    const deps = await sqlDeps({ db, auth: fakeAuth(dir) });
    for (const [token, user] of Object.entries(dir.users)) {
      const chatText = files[`tenants/${user.tenantId}/chat.txt`]!;
      const sheetCsv = files[`tenants/${user.tenantId}/sheet.csv`]!;
      expect(parseChatExport(chatText).length).toBeGreaterThan(5);
      expect(parseSheetCsv(sheetCsv)).toHaveLength(4);
      const res = await handle(
        new Request("http://127.0.0.1:10500/v1/operations/reviews", {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ chatText, sheetCsv, today: "2026-11-29" }),
        }),
        deps,
      );
      expect(res.status, token).toBe(201);
    }
  });

  it("every tenant has a ledger and a collections chat that review through the API (M2-R11)", async () => {
    const files = buildPack();
    const dir = JSON.parse(files["tenants.json"]!) as FakeDirectory;
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    const deps = await sqlDeps({ db, auth: fakeAuth(dir) });
    for (const [token, user] of Object.entries(dir.users)) {
      const ledgerCsv = files[`tenants/${user.tenantId}/ledger.csv`];
      const chatText = files[`tenants/${user.tenantId}/cobranza.txt`];
      expect(ledgerCsv, token).toBeDefined();
      expect(chatText, token).toBeDefined();
      const invoices = parseLedgerCsv(ledgerCsv!);
      expect(findDebtors(invoices, "2026-11-29").length, token).toBeGreaterThan(0);
      expect(
        findPaymentPromises(parseChatExport(chatText!), invoices, "2026-11-29").length,
        token,
      ).toBeGreaterThan(0);
      const res = await handle(
        new Request("http://127.0.0.1:10500/v1/sales/reviews", {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ chatText, ledgerCsv, today: "2026-11-29" }),
        }),
        deps,
      );
      expect(res.status, token).toBe(201);
    }
  });
});
