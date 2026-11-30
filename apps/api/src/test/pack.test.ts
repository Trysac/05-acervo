import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { migrate } from "@acervo/core";
import { MIGRATIONS_DIR, nodeSqlite, readMigrations } from "@acervo/core/node";
import { parseChatExport, parseSheetCsv } from "@acervo/engine";
import { findDebtors, findPaymentPromises, parseLedgerCsv } from "@acervo/module-sales";
import {
  findLeadTimeQuotes,
  parseInventoryCsv,
  parseSalesCsv,
  suggestReplenishment,
} from "@acervo/module-purchasing";
import { extractProcedures } from "@acervo/module-processes";
import { buildPack } from "../../../../scripts/seed.ts";
import { fakeAuth, sqlDeps, type FakeDirectory } from "../deps";
import { handle } from "../handler";

const PACK = path.resolve(import.meta.dirname, "../../../../packs/distribuidora");

/** Owner tokens: no role (owner by default) or role "owner"; member tokens are checked apart. */
const owners = (dir: FakeDirectory) =>
  Object.entries(dir.users).filter(([, u]) => (u.role ?? "owner") === "owner");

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
    for (const [token, user] of owners(dir)) {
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
    for (const [token, user] of owners(dir)) {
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

  it("every tenant has stock, sales and a supplier chat that review through the API (M3-R9)", async () => {
    const files = buildPack();
    const dir = JSON.parse(files["tenants.json"]!) as FakeDirectory;
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    const deps = await sqlDeps({ db, auth: fakeAuth(dir) });
    const today = "2026-11-30";
    for (const [token, user] of owners(dir)) {
      const inventoryCsv = files[`tenants/${user.tenantId}/inventario.csv`];
      const salesCsv = files[`tenants/${user.tenantId}/ventas.csv`];
      const chatText = files[`tenants/${user.tenantId}/proveedores.txt`];
      expect(inventoryCsv, token).toBeDefined();
      expect(salesCsv, token).toBeDefined();
      expect(chatText, token).toBeDefined();
      const items = parseInventoryCsv(inventoryCsv!);
      const quotes = findLeadTimeQuotes(parseChatExport(chatText!), items);
      expect(quotes.length, token).toBeGreaterThan(0);
      const suggestions = suggestReplenishment(items, parseSalesCsv(salesCsv!), quotes, today);
      expect(suggestions.length, token).toBeGreaterThan(0);
      expect(suggestions.length, token).toBeLessThan(items.length);
      expect(
        suggestions.some((s) => s.leadSource.kind === "chat"),
        token,
      ).toBe(true);
      const res = await handle(
        new Request("http://127.0.0.1:10500/v1/purchasing/reviews", {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ inventoryCsv, salesCsv, chatText, today }),
        }),
        deps,
      );
      expect(res.status, token).toBe(201);
    }
  });

  it("every tenant has a procedures chat that reviews through the API and fills the manual (M4-R9)", async () => {
    const files = buildPack();
    const dir = JSON.parse(files["tenants.json"]!) as FakeDirectory;
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    const deps = await sqlDeps({ db, auth: fakeAuth(dir) });
    for (const [token, user] of owners(dir)) {
      const chatText = files[`tenants/${user.tenantId}/procesos.txt`];
      expect(chatText, token).toBeDefined();
      const procedures = extractProcedures(parseChatExport(chatText!));
      expect(procedures.length, token).toBeGreaterThanOrEqual(2);
      expect(
        procedures.some((p) => p.untranscribed.length > 0),
        token,
      ).toBe(true);
      const res = await handle(
        new Request("http://127.0.0.1:10500/v1/processes/reviews", {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ chatText }),
        }),
        deps,
      );
      expect(res.status, token).toBe(201);
      const manual = await handle(
        new Request("http://127.0.0.1:10500/v1/processes/manual", {
          headers: { authorization: `Bearer ${token}` },
        }),
        deps,
      );
      expect((await manual.json()).items.length, token).toBe(procedures.length);
    }
  });

  it("every tenant has questions its own ledger answers through the API (M5-R10)", async () => {
    const files = buildPack();
    const dir = JSON.parse(files["tenants.json"]!) as FakeDirectory;
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    const deps = await sqlDeps({ db, auth: fakeAuth(dir) });
    for (const [token, user] of owners(dir)) {
      const text = files[`tenants/${user.tenantId}/preguntas.txt`];
      const ledgerCsv = files[`tenants/${user.tenantId}/ledger.csv`]!;
      expect(text, token).toBeDefined();
      const questions = text!.trim().split("\n");
      expect(questions.length, token).toBeGreaterThanOrEqual(3);
      for (const question of questions) {
        const res = await handle(
          new Request("http://127.0.0.1:10500/v1/questions/reviews", {
            method: "POST",
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify({ question, ledgerCsv, today: "2026-11-29" }),
          }),
          deps,
        );
        expect(res.status, `${token} ${question}`).toBe(201);
        const body = await res.json();
        expect(body.findings.answer.status, `${token} ${question}`).toBe("answered");
        expect(body.findings.answer.citations.length, `${token} ${question}`).toBeGreaterThan(0);
      }
    }
  });
  it("every tenant has onboarding questions its own manual answers through the API (M6-R8)", async () => {
    const files = buildPack();
    const dir = JSON.parse(files["tenants.json"]!) as FakeDirectory;
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    const deps = await sqlDeps({ db, auth: fakeAuth(dir) });
    const post = (token: string, route: string, body: unknown) =>
      handle(
        new Request(`http://127.0.0.1:10500/v1/${route}/reviews`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
        deps,
      );
    for (const [token, user] of owners(dir)) {
      const chatText = files[`tenants/${user.tenantId}/procesos.txt`]!;
      const text = files[`tenants/${user.tenantId}/incorporacion.txt`];
      expect(text, token).toBeDefined();
      const questions = text!.trim().split("\n");
      expect(questions.length, token).toBeGreaterThanOrEqual(2);
      expect((await post(token, "processes", { chatText })).status, token).toBe(201);
      for (const question of questions) {
        const res = await post(token, "onboarding", { question, chatText });
        expect(res.status, `${token} ${question}`).toBe(201);
        const body = await res.json();
        expect(body.findings.answer.status, `${token} ${question}`).toBe("answered");
        expect(body.findings.answer.steps.length, `${token} ${question}`).toBeGreaterThan(0);
      }
    }
  });

  it("every tenant has one seller member who reaches sales and nothing else (M7-R8)", async () => {
    const files = buildPack();
    const dir = JSON.parse(files["tenants.json"]!) as FakeDirectory;
    const db = nodeSqlite();
    await migrate(db, readMigrations(MIGRATIONS_DIR));
    const deps = await sqlDeps({ db, auth: fakeAuth(dir) });
    const get = (token: string, p: string) =>
      handle(
        new Request(`http://127.0.0.1:10500${p}`, {
          headers: { authorization: `Bearer ${token}` },
        }),
        deps,
      );
    const tenants = Object.keys(dir.tenants);
    expect(tenants.length).toBeGreaterThan(0);
    for (const t of tenants) {
      const token = `seller-${t}`;
      expect(dir.users[token]).toMatchObject({ tenantId: t, role: "member", areas: ["sales"] });
      expect((await get(token, "/v1/sales/reviews")).status).toBe(200);
      expect((await get(token, "/v1/operations/reviews")).status).toBe(403);
      const profile = await (await get(token, "/v1/profile")).json();
      expect(profile).toMatchObject({ tenantId: t, role: "member", modules: ["sales"] });
    }
  });
});
