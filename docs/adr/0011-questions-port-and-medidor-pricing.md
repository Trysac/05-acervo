# ADR-0011: Module 5 answers through a port; model calls are priced with vendored Medidor

- Status: accepted
- Date: 2026-11-30

## Context

- Module 5 (Preguntas al negocio) answers questions about the business with a cited number (doc 32 §2). The planned engine is project 34's text-to-SQL; it has no code yet.
- Acervo priced model calls with `estimateUsd` in the engine copied from Bolete: one hardcoded price per model, no dates. Medidor (project 35) published v1.0.0 (`api-estable`, tag commit 3010fa1) with a dated pricing table (`medidor.pricing.v1`) and a pure `costOf`.
- Medidor is not on npm and must not be published for this; its `@medidor/core` package also carries stores (node:sqlite) and ajv that Acervo's Worker does not need.

## Decision

- `QuestionEnginePort.answer({ question, ledgerCsv, today })` returns a cited answer and the call's usage. Today's adapter is `rulesEngine`: three question shapes (sales to a client in a month, a client's balance, invoice count) over the receivables ledger of module 2. Anything else is `unanswered`, never guessed.
- The answer carries the visible `sql`, the ledger header and the cited rows verbatim, so 34's engine can replace the adapter without changing the API.
- Vendor Medidor's pure domain files (`domain/cost.ts`, `types.ts`, `errors.ts`) and `pricing/pricing.json` at 3010fa1, unmodified, into `packages/core/src/vendor/medidor/`. A test pins their SHA-256. They are excluded from coverage (Medidor's own suite covers them); `priceCall` is covered here. `priceCall` wraps `costOf`: provider cost first, then the dated table; unknown model or no row → 0 with `priced: false`.
- Module 1 switches from `estimateUsd` to `priceCall`. The engine's `pricing.ts` stays as copied from Bolete (ADR 0002) but Acervo no longer calls it.

## Alternatives

- Depend on `../35-medidor/packages/core` by path: rejected; it pulls node-only stores and ajv into the Worker bundle and ties CI to a sibling checkout.
- Keep `estimateUsd`: rejected; it has no dates, so the 2027-01-01 Gemini price change would be missed.
- An LLM adapter now: deferred; the Gemini key is needs-miguel and 34 has no engine yet.

## Consequences

- Gain: one dated price table shared with Medidor; updating is a re-vendor with new hashes.
- Gain: the rules adapter gives an exact eval (hit rate, citation fidelity) and costs 0.
- Cost: calls before the table's first row (2026-11-30) or for unlisted models are recorded at 0 USD; the table is not checked for staleness at runtime (Medidor's `assertFresh` would stop answers after 30 days). Re-vendor when Medidor ships a new table.
- Cost: the rules adapter only knows Spanish question shapes over one table.
