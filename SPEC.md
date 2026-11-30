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
  - `MeterPort.record(t, call: GenAiCall)`, `spentSince(t, isoTs) → usd`; `GenAiCall` uses OpenTelemetry GenAI attribute names; prices from `priceCall` over the vendored Medidor table (ADR 0011, module 5; the engine's `lib/pricing.ts` priced module 1 until then). Adapters: in-memory, SQL.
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
- R9 GIVEN a tenant on plan `free` with `reviewsPerDay` reached WHEN it creates a review THEN the API MUST reject with 402 `plan.limit_reached` (server-side). A soft-deleted review still counts toward the day it was created: deleting never refunds quota.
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
- [x] T7 coverage gate, typecheck, eval-fast wiring — verify: `make ci`

## Invariants

- Same as modules 1–2; every number in a suggestion is traceable to a cited row or line; nothing is ordered.

# SPEC: m4-processes (Acervo module 4 — Procesos y manual vivo)

## Goal / Why

- Turn how-to explanations in a team chat into step-by-step procedures, versioned per tenant, so the business keeps a living manual (doc 32 §2). Rule-based like modules 2–3 (ADR 0010): `costUsd: 0`, `source: "live"`.

## Out of Scope

- Transcribing audio: voice notes inside a procedure are listed as `untranscribed` with their line; transcription needs a speech provider (needs-miguel, with the Gemini key).
- Editing a procedure by hand, approval workflow, export to PDF or DOCX.

## Interface Contracts

- `packages/module-processes`:
  - `extractProcedures(msgs) → Procedure[]`; `Procedure = { key, title, author, messageId, lineNo, steps: Step[], untranscribed: { messageId, lineNo }[] }`; `Step = { n, text, quote, messageId, lineNo }`.
  - `buildManual(history) → ManualEntry[]`; `history` = `{ reviewId, createdAt, procedures }[]` in save order (`createdAt`, then id); `ManualEntry = Procedure & { version, status: "new"|"updated"|"unchanged", changes: { added: string[], removed: string[] }, reviewId, updatedAt }`.
  - `runProcessesReview(deps, session, { chatText }) → Review<ProcessesFindings>`, module `"processes"`, findings `{ procedures: ManualEntry[] }`.
  - `getManual(deps, session) → ManualEntry[]`, sorted by `key`.
- `apps/api`: `POST /v1/processes/reviews` → 201 / 400 / 401 / 402; `GET` list, `GET /{id}`, `DELETE /{id}` as in module 1; `GET /v1/processes/manual` → 200 `{ items: ManualEntry[] }`. No new table.

## Requirements

- M4-R1 GIVEN a text message (not a question) whose first line, accents and case ignored, starts with `procedimiento`, `proceso`, `instructivo` or `pasos para` THEN it SHALL open a procedure titled with the rest of that line (leading `:`, `-`, `de`, `para` and trailing `:`/`.` removed); `key` = its lowercase unaccented words joined by `-`. A title with no words is not a procedure.
- M4-R2 GIVEN an open procedure THEN every later line of the title message, and every line of the author's following text messages, that starts with a step marker (`1.` `1)` `1-`, `paso 1`, `primero`, `segundo`, `tercero`, `luego`, `después`, `entonces`, `finalmente`, `por último`, `al final`, accents ignored) SHALL be a step: `quote` = the line verbatim, `text` = it without the marker, `lineNo` = the chat line it is on, `n` = 1-based order of appearance.
- M4-R3 GIVEN an open procedure THEN it SHALL close at the next title (anyone) or at a text message by its author with no step line; other authors' messages, system and deleted lines are skipped; the author's media messages are added to `untranscribed`. A procedure with no steps is dropped; when one chat repeats a key, the last one wins.
- M4-R4 GIVEN the tenant's processes reviews in save order THEN the manual SHALL hold the latest procedure per key; `version` starts at 1 and grows by 1 each time the step texts (accents, case and spacing ignored) change; `status` = `new` on version 1, `updated` when the version grew, else `unchanged`; `changes` lists step texts added and removed against the previous version. A deleted review drops out of the history.
- M4-R5 GIVEN a new processes review THEN its findings SHALL be its procedures versioned against the manual before it, sorted by key.
- M4-R6 GIVEN tenants A and B WHEN B reads, lists or deletes an A processes review or reads its manual THEN it SHALL behave as absent; processes reviews are invisible under other modules' routes and vice versa; a `tenantId` in body or query is ignored.
- M4-R7 GIVEN the daily plan limit WHEN a processes review is created THEN it SHALL count against the shared `reviewsPerDay`, atomically; reading the manual never counts.
- M4-R8 GIVEN the labelled processes fixture WHEN the fast eval runs THEN step precision and recall SHALL be ≥ 0.9, every `quote` SHALL equal its chat line (fidelity 1.0), and the procedure key set SHALL match the labels exactly.
- M4-R9 GIVEN `make seed` THEN each tenant SHALL also get `procesos.txt`, byte-identical across runs; modules 1–3 files unchanged.

## Task plan (atomic)

- [x] T1 (M4-R1–R3, R8) procedure extraction + labelled eval — verify: `npx vitest run --project processes`
- [x] T2 (M4-R4, R5) manual and versions — verify: `npx vitest run --project processes`
- [x] T3 (M4-R5, R7) `runProcessesReview`, `getManual` — verify: `npx vitest run --project processes`
- [x] T4 (M4-R6) API routes + OpenAPI + contract and isolation tests — verify: `npx vitest run --project api`
- [x] T5 (M4-R9) pack files — verify: `make seed && git diff --exit-code packs`
- [x] T6 coverage gate, typecheck, eval-fast wiring — verify: `make ci`

## Invariants

- Same as modules 1–3; every step is traceable to one chat line; versions are derived from stored reviews, never from a counter.

# SPEC: m5-questions (Acervo module 5 — Preguntas al negocio)

## Goal / Why

- Answer business questions ("¿cuánto le vendimos a Bodega Sur en octubre?") with the number, the visible query and the cited sheet rows (doc 32 §2). The answer engine is a port: the text-to-SQL engine of project 34 plugs in later; today a rule-based adapter answers three question shapes over the receivables ledger (ADR 0011).
- Every model call is priced with Medidor v1.0.0's dated table, vendored into core (ADR 0011), replacing the engine's hardcoded price.

## Out of Scope

- Free-form text-to-SQL, charts, other tables than the ledger, follow-up questions (project 34).
- Areas and permissions per area (module 7).

## Interface Contracts

- `packages/core`: `priceCall({ model, tokensIn, tokensOut, at, costUsd? }) → { costUsd, priced }` over `vendor/medidor` (byte-identical to Medidor 3010fa1).
- `packages/module-questions`:
  - `QuestionEnginePort.answer({ question, ledgerCsv, today }) → EngineResult`; `EngineResult = { answer: Answer, usage: { provider, model, tokensIn, tokensOut, latencyMs, costUsd? } }`.
  - `Answer = { status: "answered", kind: "sales"|"balance"|"invoices", value, sql, columns, rows: string[][], citations: { table: "ledger", rowNo }[] } | { status: "unanswered", reason: "unsupported_question"|"unknown_client"|"budget_exhausted" }`.
  - `rulesEngine` (adapter, provider `rules`, model `acervo-rules-1`); `runQuestionsReview(deps, session, { question, ledgerCsv, today? }) → Review<QuestionsFindings>`, module `"questions"`, findings `{ question, answer }`.
- `apps/api`: `POST /v1/questions/reviews` → 201 / 400 / 401 / 402; `GET` list, `GET /{id}`, `DELETE /{id}` as in module 1. No new table.

## Requirements

- M5-R1 GIVEN a model call with usage THEN its cost SHALL be the provider's `costUsd` when given, else Medidor's `costOf` at the call's time with the vendored table (`priced: true`); an unknown model or a time with no price row SHALL cost 0 with `priced: false`, never throw. Modules 1 and 5 record that cost on the meter.
- M5-R2 GIVEN a question whose words (accents and case ignored) ask how much was sold to a client (`cuánto … vend…`), optionally in a month (`enero` … `diciembre`, optional year) THEN the answer SHALL be the sum of `monto` of that client's invoices, issued in that month when one is named; with no year, the latest such month not after `today`.
- M5-R3 GIVEN a question asking how much a client owes (`cuánto … debe`) THEN the answer SHALL be the sum of `monto − pagado` of that client's invoices with a positive balance.
- M5-R4 GIVEN a question asking how many invoices were issued (`cuántas facturas`), optionally to a client and in a month THEN the answer SHALL be that count.
- M5-R5 GIVEN an answer THEN `citations` SHALL be exactly the ledger rows summed or counted, `rows` their cells verbatim in the same order, `sql` a SELECT over table `ledger` stating the filters, and `columns` the ledger header. The client is the ledger client whose name (accents and case ignored) appears in the question, longest match first.
- M5-R6 GIVEN a question of no known shape, or no ledger client in a shape that needs one THEN the answer SHALL be `unanswered` with `unsupported_question` or `unknown_client`; no number is guessed.
- M5-R7 GIVEN the tenant's AI spend today ≥ the plan's `aiDailyBudgetUsd` THEN the engine SHALL NOT be called and the answer SHALL be `unanswered` `budget_exhausted`; otherwise each engine call SHALL be recorded on the meter (OTel names, M5-R1 cost) and its cost put on the review.
- M5-R8 GIVEN tenants A and B WHEN B reads, lists or deletes an A questions review THEN it SHALL behave as absent; questions reviews are invisible under other modules' routes and vice versa; a `tenantId` in body or query is ignored. Every review counts against the shared `reviewsPerDay`, atomically.
- M5-R9 GIVEN the labelled questions fixture WHEN the fast eval runs THEN the hit rate (status, value and cited row set all equal the label) SHALL be ≥ 0.9 and citation fidelity (every `rows[i]` equals ledger row `citations[i].rowNo`) SHALL be 1.0.
- M5-R10 GIVEN `make seed` THEN each tenant SHALL also get `preguntas.txt` (questions answerable over its `ledger.csv`), byte-identical across runs; modules 1–4 files unchanged.

## Task plan (atomic)

- [x] T1 (M5-R1) vendored Medidor + `priceCall`, module 1 switched — verify: `npx vitest run --project core --project operations`
- [x] T2 (M5-R2–R6, R9) rules engine + labelled eval — verify: `npx vitest run --project questions`
- [x] T3 (M5-R7, R8) `runQuestionsReview` — verify: `npx vitest run --project questions`
- [x] T4 (M5-R8) API routes + OpenAPI + contract and isolation tests — verify: `npx vitest run --project api`
- [x] T5 (M5-R10) pack files — verify: `make seed && git diff --exit-code packs`
- [x] T6 coverage gate, typecheck, eval-fast wiring — verify: `make ci`

## Invariants

- Same as modules 1–4; every number is traceable to cited ledger rows; the vendored Medidor files stay byte-identical to their recorded hashes.

# SPEC: m6-onboarding (Acervo module 6 — Incorporación de personal)

## Goal / Why

- A new employee asks how something is done ("¿cómo recibo un pedido?") and Acervo answers with the tenant's manual procedure and real cases from the team chat, each cited to its chat line (doc 32 §2). Rule-based retrieval like modules 2–4 (ADR 0012): `costUsd: 0`, `source: "live"`, meter untouched.

## Out of Scope

- Generated prose answers, embeddings or an LLM ranker (live provider, needs-miguel); learning paths per role and permissions per area (module 7).
- Storing chats: cases come only from the `chatText` sent with the question.

## Interface Contracts

- `packages/module-processes`: `isProcedureLine(line) → boolean` (an M4-R1 title or M4-R2 step line).
- `packages/module-onboarding`:
  - `stems(text) → string[]` (distinct, in order); `answerOnboarding(question, manual: ManualEntry[], msgs: ChatMessage[]) → OnboardingAnswer`.
  - `OnboardingAnswer = { status: "answered", procedure: { key, title, version, author, lineNo }, steps: Step[], cases: Case[] } | { status: "unanswered", reason: "no_manual" | "no_match" }`; `Case = { author, messageId, lineNo, quote }`.
  - `runOnboardingReview(deps, session, { question, chatText? }) → Review<OnboardingFindings>`, module `"onboarding"`, findings `{ question, answer }`; the manual is module 4's `getManual` for the session tenant.
- `apps/api`: `POST /v1/onboarding/reviews` → 201 / 400 / 401 / 402; `GET` list, `GET /{id}`, `DELETE /{id}` as in module 1. No new table.

## Requirements

- M6-R1 GIVEN a text THEN its terms SHALL be its words (accents and case ignored, split on non-letters and digits) of 4 or more characters, minus a fixed Spanish stop list; a term's stem is its first 5 characters after dropping one final `s`; text with no stems matches nothing.
- M6-R2 GIVEN a question and the tenant's manual THEN each procedure SHALL score 2 × (question stems in its title) + (question stems in its steps and not in its title); the answer SHALL be the highest-scoring procedure with score ≥ 2, ties broken by key; `steps` are its manual steps verbatim with their chat lines.
- M6-R3 GIVEN an empty manual THEN the answer SHALL be `unanswered` `no_manual`; no procedure with score ≥ 2 → `no_match`. Nothing is guessed.
- M6-R4 GIVEN an answered procedure and a team chat THEN `cases` SHALL be up to 3 text messages sharing ≥ 2 stems with the procedure's title and steps, none of whose lines is a procedure line (M6 `isProcedureLine`), ordered by shared stems (desc) then line; `quote` = the message text verbatim, `lineNo` its first chat line. No chat → no cases.
- M6-R5 GIVEN tenants A and B WHEN B reads, lists or deletes an A onboarding review THEN it SHALL behave as absent; B's question never sees A's manual; onboarding reviews are invisible under other modules' routes and vice versa; a `tenantId` in body or query is ignored.
- M6-R6 GIVEN the daily plan limit WHEN an onboarding review is created THEN it SHALL count against the shared `reviewsPerDay`, atomically; an empty or over-500-character question, or an unreadable chat, is `input.invalid`.
- M6-R7 GIVEN the labelled onboarding fixture WHEN the fast eval runs THEN the hit rate (status, procedure key or reason, and case line set all equal the label) SHALL be ≥ 0.9, and every step `quote` and case `quote` SHALL equal its chat text (fidelity 1.0).
- M6-R8 GIVEN `make seed` THEN each tenant SHALL also get `incorporacion.txt` (questions its own `procesos.txt` manual answers), byte-identical across runs; modules 1–5 files unchanged.

## Task plan (atomic)

- [x] T1 (M6-R1–R4, R7) retrieval + `isProcedureLine` + labelled eval — verify: `npx vitest run --project onboarding --project processes`
- [x] T2 (M6-R5, R6) `runOnboardingReview` — verify: `npx vitest run --project onboarding`
- [x] T3 (M6-R5) API routes + OpenAPI + contract and isolation tests — verify: `npx vitest run --project api`
- [x] T4 (M6-R8) pack files — verify: `make seed && git diff --exit-code packs`
- [x] T5 coverage gate, typecheck, eval-fast wiring — verify: `make ci`

## Invariants

- Same as modules 1–5; every step and case is traceable to one chat line; the manual is read, never written, by module 6.

# SPEC: m7-profile (Acervo module 7 — Perfil empresa)

## Goal / Why

- The owner signs in with the company's identity provider (OIDC) and decides which areas each member sees; a member with only `sales` cannot read operations, purchasing or any other module's reviews (doc 32 §2, ADR 0013). Permissions are checked in one place, deny by default.
- An optional local model (Ollama on loopback) can replace the demo LLM for module 1, so a company can run Acervo with no cloud model and no key.

## Out of Scope

- A hosted identity provider, its client secrets or the browser login flow (redirect, PKCE, cookies): needs-miguel. Acervo receives an ID token as the bearer and verifies it.
- Wiring `OidcAuth` into a runtime entry point: OIDC is verified in tests, not wired to a runtime; real wiring is needs-miguel (identity provider, odd/tasks/m7-profile.md T10). The local server and the Worker serve local-lite with `FakeAuth` only.
- Fetching a remote JWKS in tests or CI; billing; per-area plan limits; inviting by email.

## Interface Contracts

- `packages/core`:
  - `MODULES` (the six module names), `type ModuleName`, `type Role = "owner" | "member"`; `Session` gains `role: Role` and `areas: readonly ModuleName[]`.
  - `canAccess(session, module) → boolean`; `accessibleModules(session) → ModuleName[]` (in `MODULES` order).
  - `FakeUser` gains optional `role` and `areas`; missing `role` → `owner` (the existing demo tokens keep full access). `FakeAuth` resolves tokens from its fixed directory only and ignores `MembershipRepository`: a member created through `/v1/profile/members` in local-lite cannot sign in until a real `OidcAuth` is wired.
  - `OidcAuth implements AuthPort`: `new OidcAuth({ issuer, audience, keys, members, tenants })`; `keys` is a `jose` key resolver (`createLocalJWKSet` in tests, `createRemoteJWKSet` in production wiring).
  - `MembershipRepository`: `findByIdentity(issuer, subject)`, `list(tenantId)`, `create(m)`, `setAreas(tenantId, userId, areas)`, `remove(tenantId, userId, at)`; `TenantDirectory.get(tenantId)`. Memory and SQL adapters.
  - `AppError("auth.forbidden")` → 403, copy in EN/ES catalogs.
- `packages/module-operations`: `OllamaLlm implements LlmPort` (`new OllamaLlm({ baseUrl, model, fetch })`).
- `apps/api`:
  - `GET /v1/profile` → 200 `{ tenantId, userId, plan, locale, role, areas, modules }` for any session.
  - `GET /v1/profile/members`, `POST /v1/profile/members` `{ issuer, subject, areas }`, `PUT /v1/profile/members/{userId}` `{ areas }`, `DELETE /v1/profile/members/{userId}`: owner only.
- Migration `0003-tenants-and-memberships.sql`: tables `tenants` and `memberships`.

## Requirements

- M7-R1 GIVEN a session THEN `canAccess` SHALL be true for every module when `role` is `owner`, and for a `member` only for modules listed in `areas`; an unknown role, an unknown module or empty areas SHALL deny.
- M7-R2 GIVEN any module route (reviews, reminders, the manual) WHEN the session cannot access that module THEN the API SHALL answer 403 `auth.forbidden` before reading or writing anything; `/v1/profile` needs only a session. The check lives in one function of the handler.
- M7-R3 GIVEN an ID token WHEN `OidcAuth` resolves it THEN it SHALL return a session only if `jose` verifies the signature (RS256 or ES256) against `keys`, `iss` equals the issuer, `aud` contains the audience, `exp` and `nbf` hold (60 s tolerance), and an active membership exists for (`iss`, `sub`) whose tenant exists; anything else is `null` (401). Tenant, role and areas come from the membership, never from token claims.
- M7-R4 GIVEN memberships THEN every read and write but `findByIdentity` SHALL be scoped by the session tenant; `findByIdentity` is the one login lookup and returns only active rows; (`issuer`, `subject`) is unique among active rows; removal is a soft delete.
- M7-R5 GIVEN tenants A and B WHEN B's owner lists, updates or removes an A member THEN it SHALL behave as absent (404); a `tenantId` in body or query is ignored; a member calling a members route gets 403; areas outside `MODULES` or a duplicate identity are `input.invalid`; an owner cannot remove themself or change their own areas (`input.invalid`).
- M7-R6 GIVEN the cross-area matrix (owner and members with different areas, per tenant, against every module route) WHEN the fast eval runs THEN the leak rate (forbidden requests answered 2xx, plus any listing holding another area's or tenant's review id) SHALL be 0, and the owner and allowed members SHALL reach every route they may (reach 1.0).
- M7-R7 GIVEN `ACERVO_LLM=ollama` THEN `OllamaLlm` SHALL send the classify request to `POST {baseUrl}/api/chat` (`stream: false`, temperature 0) and map `message.content`, `prompt_eval_count`, `eval_count` and the measured latency; `baseUrl` SHALL be a loopback host (`127.0.0.1`, `localhost`, `[::1]`) or construction fails; a non-2xx or malformed reply throws. The default stays the demo LLM; cost per call 0 USD.
- M7-R8 GIVEN `make seed` THEN `tenants.json` SHALL also hold one member token per tenant with fixed areas, byte-identical across runs; every other pack file is unchanged.

## Task plan (atomic)

- [x] T1 (M7-R1) access rule, `Session` fields, `FakeUser` role/areas — verify: `npx vitest run --project core`
- [x] T2 (M7-R3, R4) migration, membership and tenant repositories, `OidcAuth` — verify: `npx vitest run --project core`
- [x] T3 (M7-R2, R5) handler check, profile and members routes, OpenAPI, isolation tests — verify: `npx vitest run --project api`
- [x] T4 (M7-R6) cross-area leak eval in `eval-fast` — verify: `make eval-fast`
- [x] T5 (M7-R7) `OllamaLlm` and `ACERVO_LLM` wiring — verify: `npx vitest run --project operations --project api`
- [x] T6 (M7-R8) pack member tokens — verify: `make seed && git diff --exit-code packs`
- [x] T7 coverage gate, typecheck, `make ci` — verify: `make ci`

## Invariants

- Same as modules 1–6; tenant id, role and areas come only from the AuthPort; no route reads data before the area check; no token, key or identity provider secret is in the repo.
