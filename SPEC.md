# SPEC: m1-operations (Acervo module 1 — Operaciones)

## Goal / Why

- Acervo hosts Bolete's pure engine as module 1 (operations: contradictions, oversold, overdue, open promises) behind a multi-tenant API that runs with no external services.
- Closing module 1 (`fase-1-cerrada` in STATE.md) unblocks the next project on this PC; every later module reuses the tenancy, metering and i18n built here.

## Out of Scope

- UI (rebuilt with hub tokens in a later block; Bolete's TanStack/Lovable UI is not copied).
- Real Gemini calls, Cloudflare deploy, real D1/R2 (needs-miguel); Postgres/Docker (docker-phase.md).
- SSO and per-area permissions (module 7).

## Interface Contracts

- `packages/engine` — Bolete engine copied from `Trysac/bolete-operations-agent@619b423` (ADR 0002). Public API unchanged.
- `packages/core`:
  - `AuthPort.resolve(token) → Session | null`; `Session = { tenantId, userId, locale, plan }` (plan from the tenant record, never from the request).
  - `ReviewRepository` (tenant-scoped): `save(t, r)`, `get(t, id) → Review | null`, `list(t) → Review[]`, `softDelete(t, id) → boolean`, `countSince(t, isoTs) → number`. Adapters: in-memory, SQL (`SqlDatabase`, D1-shaped; tested on `node:sqlite`).
  - `MeterPort.record(t, call: GenAiCall)`, `spentSince(t, isoTs) → usd`; `GenAiCall` uses OpenTelemetry GenAI attribute names; prices from engine `lib/pricing.ts`. Adapters: in-memory, SQL.
  - `t(locale, key, params?) → string`; catalogs `packages/core/src/messages/{en,es}.json`.
  - `AppError(code, status)`; codes are catalog keys.
- `packages/module-operations`: `runOperationsReview(deps, session, input) → Review` where `input = { chatText, sheetCsv, today? }`.
- `apps/api`: `handle(request, deps) → Response` (Cloudflare Workers `fetch` shape). Contract: `contracts/openapi.json`.
  - `GET /v1/health` → 200 `{ status: "ok" }` (no auth).
  - `POST /v1/operations/reviews` → 201 `Review` / 400 `input.invalid` / 401 `auth.required` / 402 `plan.limit_reached`.
  - `GET /v1/operations/reviews` → 200 `{ items: ReviewSummary[] }`.
  - `GET /v1/operations/reviews/{id}` → 200 `Review` / 404 `review.not_found`.
  - `DELETE /v1/operations/reviews/{id}` → 204 / 404 `review.not_found`.
  - Errors: `{ error: { code, message } }`, `message` from the catalog in the session (or `Accept-Language`) locale.

## Requirements

- R1 GIVEN the copied engine WHEN its Bolete suites run inside Acervo THEN all SHALL pass; only UI-coupled cases are excluded and listed in ADR 0002.
- R2 GIVEN a request without a valid bearer token WHEN any `/v1/operations/*` route is called THEN the API MUST reject with 401 `auth.required`.
- R3 GIVEN a session WHEN a review is created THEN its tenant SHALL be the session tenant; a `tenantId` in body or query MUST be ignored.
- R4 GIVEN tenants A and B WHEN A reads, lists, deletes a B review by id THEN the system SHALL behave as if it does not exist (404 / absent), for both repository adapters.
- R5 GIVEN chat + sheet text WHEN a review runs THEN it SHALL return contradictions (via `LlmPort`), oversold SKUs, overdue deliveries and open promises, each citing chat line and/or sheet row.
- R6 GIVEN no `GEMINI_API_KEY` WHEN a review runs THEN the demo LLM adapter SHALL answer from recordings keyed by SHA-256 of the request; a miss SHALL return `source: "sample"`, a `fallbackReason` and no invented contradictions (deterministic findings still returned).
- R7 GIVEN any LLM call WHEN it finishes THEN the meter SHALL record one `GenAiCall` (`gen_ai.provider.name`, operation, model, input/output tokens, cost USD, latency, tenant) and the review SHALL carry `costUsd`.
- R8 GIVEN a tenant whose AI spend today ≥ its daily budget WHEN a review runs THEN the LLM MUST NOT be called; deterministic findings SHALL still be returned with `fallbackReason: "budget_exhausted"`.
- R9 GIVEN a tenant on plan `free` with `reviewsPerDay` reached WHEN it creates a review THEN the API MUST reject with 402 `plan.limit_reached` (server-side).
- R10 GIVEN the EN and ES catalogs WHEN tests run THEN both SHALL have the same keys and every `AppError` code SHALL exist in both.
- R11 GIVEN malformed chat or sheet text WHEN a review is posted THEN the API MUST reject with 400 `input.invalid` and a catalog message, never raw exception text.
- R12 GIVEN `packs/distribuidora` WHEN `make seed` runs twice THEN it SHALL produce byte-identical synthetic tenants (fixed seed); no real names or data.
- R13 GIVEN every API response in the contract tests THEN its body SHALL validate against `contracts/openapi.json`.
- R14 GIVEN `make ci` THEN it SHALL run format, lint, typecheck, tests+coverage (domain ≥ 90 %, total ≥ 80 %), contracts, gitleaks, dependency audit and fast evals, and append one line to `devlog/ci.jsonl`.

## Task plan (atomic)

- [x] T1 (R1) copy engine + suites, ADR 0002 — verify: `npx vitest run --project engine`
- [x] T2 (R10) i18n catalogs + `t` + AppError — verify: `npx vitest run --project core`
- [x] T3 (R2,R3) AuthPort + fake adapter + session — verify: `npx vitest run --project core`
- [x] T4 (R4) ReviewRepository in-memory + SQL adapters + isolation suite — verify: `npx vitest run --project core`
- [x] T5 (R7,R8) MeterPort + budget — verify: `npx vitest run --project core`
- [x] T6 (R5,R6,R8) operations use case + demo LLM — verify: `npx vitest run --project operations`
- [x] T7 (R2,R3,R9,R11,R13) API handler + OpenAPI contract tests — verify: `npx vitest run --project api`
- [x] T8 (R12) distribuidora pack + seed script — verify: `make seed && git diff --exit-code packs`
- [x] T9 (R14) Makefile, run-target, hooks, devlog — verify: `make ci`

## Open questions (closed)

- Package manager: npm workspaces (ADR 0003). DB: D1-shaped SQL port, `node:sqlite` in tests (ADR 0004).

## Invariants

- Tenant id comes only from the session; every repository method takes it first.
- Engine code stays framework-free (no React, TanStack, DOM at import time).
- No user-facing string outside the catalogs in new code (engine Spanish copy is inherited, ADR 0002).

---

# SPEC: m2-sales (Acervo module 2 — Ventas y cobranza)

## Goal / Why

- Debtors from the receivables sheet, payment promises from the collections chat, and one reminder draft per debtor that a person approves before anything leaves (doc 32 §2). Rule-based: no LLM call, meter untouched, `costUsd: 0`, `source: "live"`.

## Out of Scope

- Sending reminders (WhatsApp/email provider: needs-miguel); approval only marks them ready.
- Payment dates and partial-payment history beyond the `pagado` column.

## Interface Contracts

- `packages/module-sales`:
  - `parseLedgerCsv(text) → Invoice[]`; header `factura,cliente,monto,emitida,vence,pagado` or `invoice,client,amount,issued,due,paid` (`,` or `;`); `Invoice = { rowNo, invoice, client, amount, issued, due, paid }`.
  - `findDebtors(invoices, today) → Debtor[]`; `Debtor = { client, balance, daysOverdue, bucket: "1-30"|"31-60"|"61-90"|"90+", rows: number[] }`.
  - `findPaymentPromises(msgs, invoices, today) → PaymentPromise[]`; `PaymentPromise = { messageId, lineNo, author, client: string|null, quote, promisedDate: string|null, status: "pending"|"broken"|"settled"|"undated" }`.
  - `draftReminders(debtors, promises, locale) → ReminderDraft[]` (text from the catalogs).
  - `runSalesReview(deps, session, { chatText, ledgerCsv, today? }) → SalesReview` (`Review<SalesFindings>`, module `"sales"`).
- `packages/core`: `ReminderRepository` (tenant-scoped): `saveMany(t, rs)`, `get(t, id)`, `list(t, { status? })`, `approve(t, id, userId, at) → "approved"|"not_found"|"not_draft"`, `softDeleteByReview(t, reviewId, at)`. Adapters: in-memory, SQL (`migrations/0002-reminders.sql`).
- `apps/api` (`contracts/openapi.json`):
  - `POST /v1/sales/reviews` → 201 / 400 `input.invalid` / 401 / 402 `plan.limit_reached`; `GET` list, `GET /{id}`, `DELETE /{id}` as in module 1.
  - `GET /v1/sales/reminders?status=draft|approved` → 200 `{ items: Reminder[] }`.
  - `POST /v1/sales/reminders/{id}/approve` → 200 `Reminder` / 404 `reminder.not_found` / 409 `reminder.not_draft`.

## Requirements

- M2-R1 GIVEN a ledger CSV WHEN parsed THEN rows SHALL keep their 1-based `rowNo` (header = 1); a missing column, a non-numeric amount or an invalid ISO date MUST reject with 400 `input.invalid`.
- M2-R2 GIVEN invoices and `today` WHEN debtors are computed THEN each client with `amount - paid > 0` on an invoice due before `today` SHALL appear once with the summed overdue balance, the max days overdue, its aging bucket and the cited rows; order balance desc, then client asc.
- M2-R3 GIVEN a chat text message with a payment verb (pago, deposito, transfiero, abono, cancelo, yapeo) WHEN promises are found THEN it SHALL cite line and verbatim quote, link the client by exact or alias name (`Bodega Sur` ↔ `Sur`), resolve `hoy`, `mañana`, `pasado mañana`, weekday names and `dd/mm` against the message date, else `promisedDate: null`.
- M2-R4 GIVEN a promise WHEN classified THEN status SHALL be `settled` if the client has no open balance, `undated` without a date, `broken` if the date is before `today`, else `pending`.
- M2-R5 GIVEN debtors WHEN reminders are drafted THEN one draft per debtor SHALL be built from the catalog in the session locale (broken-promise wording when the client has a broken promise), status `draft`.
- M2-R6 GIVEN a draft WHEN `approve` is called THEN it SHALL become `approved` with `approvedBy` = session user and `approvedAt`; approving again MUST answer 409 `reminder.not_draft`.
- M2-R7 GIVEN tenants A and B WHEN B reads, lists or approves an A reminder THEN it SHALL behave as absent (404 / not listed), on both adapters; sales and operations reviews are not visible under each other's routes.
- M2-R8 GIVEN a sales review is deleted THEN its reminders SHALL no longer be listed or approvable.
- M2-R9 GIVEN the daily plan limit WHEN a sales review is created THEN it SHALL count against the same `reviewsPerDay` as module 1, atomically (ADR 0008).
- M2-R10 GIVEN the labelled collections fixture WHEN the fast eval runs THEN promise precision and recall SHALL be ≥ 0.9 and every quote SHALL equal its chat line text (citation fidelity 1.0).
- M2-R11 GIVEN `make seed` THEN each tenant SHALL also get `ledger.csv` and `cobranza.txt`, byte-identical across runs; module 1 files unchanged.

## Task plan (atomic)

- [x] T1 (M2-R1,R2) ledger parser + debtors — verify: `npx vitest run --project sales`
- [x] T2 (M2-R3,R4,R10) payment promises + labelled eval — verify: `npx vitest run --project sales`
- [x] T3 (M2-R5) reminder drafts from catalogs — verify: `npx vitest run --project sales`
- [x] T4 (M2-R6–R8) ReminderRepository, migration 0002, isolation suite — verify: `npx vitest run --project core`
- [x] T5 (M2-R9) `runSalesReview` — verify: `npx vitest run --project sales`
- [x] T6 (M2-R6–R8) API routes + OpenAPI + contract tests — verify: `npx vitest run --project api`
- [x] T7 (M2-R11) pack ledger + collections chat — verify: `make seed && git diff --exit-code packs`
- [x] T8 coverage gate for `packages/module-sales`, typecheck wiring — verify: `make ci`

## Invariants

- Same as module 1; reminder text only from the catalogs; nothing is sent without `approved`.

# SPEC: m3-purchasing (Acervo module 3 — Compras e inventario)

## Goal / Why

- Suggested replenishment per SKU from recent sales and supplier lead times, each figure cited to its sheet row or chat line (doc 32 §2). Rule-based like module 2 (ADR 0009): `costUsd: 0`, `source: "live"`.

## Out of Scope

- Purchase orders, approval or sending to suppliers; supplier prices; multi-warehouse stock.
- Seasonality or forecasting beyond a trailing average.

## Interface Contracts

- `packages/module-purchasing`:
  - `parseInventoryCsv(text) → Item[]`; header `sku,producto,stock,proveedor,plazo_dias,lote` or `sku,product,stock,supplier,lead_days,lot`; `Item = { rowNo, sku, product, stock, supplier, leadDays, lot }`.
  - `parseSalesCsv(text) → Sale[]`; header `fecha,sku,cantidad` or `date,sku,qty`; `Sale = { rowNo, date, sku, qty }`.
  - `findLeadTimeQuotes(msgs, items) → LeadTimeQuote[]`; `LeadTimeQuote = { messageId, lineNo, author, sku, quote, days }`.
  - `suggestReplenishment(items, sales, quotes, today) → Suggestion[]`; `Suggestion = { sku, product, supplier, stock, dailyDemand, leadDays, leadSource: { kind: "sheet", rowNo } | { kind: "chat", lineNo, messageId }, reorderPoint, daysOfCover, qty, urgency: "stockout"|"reorder", inventoryRow, salesRows }`.
  - `runPurchasingReview(deps, session, { inventoryCsv, salesCsv, chatText, today? }) → PurchasingReview` (`Review<PurchasingFindings>`, module `"purchasing"`).
- `apps/api`: `POST /v1/purchasing/reviews` → 201 / 400 / 401 / 402; `GET` list, `GET /{id}`, `DELETE /{id}` as in module 1. No new table.

## Requirements

- M3-R1 GIVEN an inventory or sales CSV WHEN parsed THEN rows SHALL keep their 1-based `rowNo`; a missing column, a duplicate inventory SKU, a non-integer or negative stock/qty, a non-integer or negative `plazo_dias`, `lote < 1` or an invalid ISO date MUST reject with 400 `input.invalid`. Sales rows for unknown SKUs are ignored.
- M3-R2 GIVEN sales and `today` WHEN demand is computed THEN `dailyDemand` SHALL be the sum of `qty` dated in the 28 days before `today` (today excluded) divided by 28, rounded to 2 decimals, citing those sales rows.
- M3-R3 GIVEN a text message naming a SKU (code or full product name, accents and case ignored) with a delivery verb (llega, llegan, entrega, entregan, entregamos, despacho, despachamos, demora, demoran, tarda, tardan) and a delay (`en N días`, `N días`, `una semana`, `N semanas`, `mañana`, `pasado mañana`, a weekday resolved after the message date) THEN it SHALL yield one quote per named SKU with verbatim text, line and `days`; questions (`¿`/`?`) never count.
- M3-R4 GIVEN quotes for a SKU THEN the latest one SHALL set `leadDays` (`leadSource.kind = "chat"`), else `plazo_dias` (`kind = "sheet"`).
- M3-R5 GIVEN demand `d > 0` and lead `L` THEN `reorderPoint = ceil(d·(L+3))`; when `stock ≤ reorderPoint` a suggestion SHALL be made with `qty` = `ceil(d·(L+3+14)) − stock` rounded up to a multiple of `lote` (at least one `lote`), `urgency = "stockout"` if `stock < d·L` else `"reorder"`, `daysOfCover = floor(stock/d)`. Order: stockout first, then `daysOfCover` asc, then SKU asc. SKUs with `d = 0` are never suggested.
- M3-R6 GIVEN tenants A and B WHEN B reads, lists or deletes an A purchasing review THEN it SHALL behave as absent; purchasing reviews are invisible under the other modules' routes and vice versa; a `tenantId` in the body is ignored.
- M3-R7 GIVEN the daily plan limit WHEN a purchasing review is created THEN it SHALL count against the shared `reviewsPerDay`, atomically.
- M3-R8 GIVEN the labelled purchasing fixture WHEN the fast eval runs THEN lead-time quote precision and recall SHALL be ≥ 0.9, every quote SHALL equal its chat line (fidelity 1.0), and the suggested SKU set SHALL match the labels with precision and recall ≥ 0.9.
- M3-R9 GIVEN `make seed` THEN each tenant SHALL also get `inventario.csv`, `ventas.csv` and `proveedores.txt`, byte-identical across runs; module 1 and 2 files unchanged.

## Task plan (atomic)

- [x] T1 (M3-R1) inventory + sales parsers — verify: `npx vitest run --project purchasing`
- [x] T2 (M3-R3,R4,R8) lead-time quotes + labelled eval — verify: `npx vitest run --project purchasing`
- [x] T3 (M3-R2,R5) demand + replenishment — verify: `npx vitest run --project purchasing`
- [x] T4 (M3-R7) `runPurchasingReview` — verify: `npx vitest run --project purchasing`
- [x] T5 (M3-R6) API routes + OpenAPI + contract and isolation tests — verify: `npx vitest run --project api`
- [x] T6 (M3-R9) pack files — verify: `make seed && git diff --exit-code packs`
- [ ] T7 coverage gate, typecheck, eval-fast wiring — verify: `make ci`

## Invariants

- Same as modules 1–2; every number in a suggestion is traceable to a cited row or line; nothing is ordered.
