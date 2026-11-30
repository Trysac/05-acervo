# Changelog

All notable changes to this project are documented here (Keep a Changelog, SemVer).

## [Unreleased]

## [1.0.0] - 2026-11-30

### Added

- Bolete operations engine copied into `packages/engine` (origin 619b423, ADR 0002).
- Tenancy from the session only, with an isolation suite per table and endpoint (ADR 0005).
- Core adapters: auth, review repository (in-memory and D1-shaped SQL), OTel GenAI meter, daily budget, EN/ES message catalogs (ADR 0004).
- Operations review use case with a deterministic demo LLM keyed by input hash and plan limits.
- `/v1` API with an OpenAPI 3.1 contract, contract tests, loopback server and worker entry.
- Synthetic `packs/distribuidora` and a byte-identical seed script.
- Local CI: `make ci` (format, lint, types, coverage gates, contracts, gitleaks, audit, semgrep, fast evals), pre-push hook, `make doctor`, `devlog/ci.jsonl` (ADR 0006).
- `make push` and a pre-push hook that skips commits already covered by a clean green run, so the ci ledger is committed with no leftovers (ADR 0007).
- `make report`: `docs/development-report.md` with SVG charts, aggregated from `devlog/*.jsonl`, ADRs and `odd/tasks` (protocol §4.3).
- Module 2 Ventas y cobranza: ledger aging, payment promises from the chat, EN/ES reminder drafts with approval that never sends, `/v1/sales` routes, migration 0002, per-tenant ledger and collections chat in the pack (ADR 0008).
- Module 3 Compras e inventario: strict stock and sales sheets, supplier lead times read from the chat with citations, rule-based replenishment suggestions, `/v1/purchasing` routes on the shared reviews table and plan limit, per-tenant stock, sales and supplier chat in the pack (ADR 0009).
- Module 4 Procesos y manual vivo: step-by-step procedures read from team chats with a citation per step, a living manual versioned per tenant with added and removed steps, voice notes listed as untranscribed, `/v1/processes` routes on the shared reviews table and plan limit, a per-tenant procedures chat in the pack (ADR 0010).
- Module 5 Preguntas al negocio: a question-engine port with a rules adapter that answers sales, balance and invoice-count questions over the ledger with its query and cited rows, budget-gated and metered; `/v1/questions` routes on the shared reviews table and plan limit; per-tenant questions in the pack (ADR 0011).
- Module 6 Incorporación de personal: a new employee's question answered with the tenant's manual procedure and up to 3 real cases from the team chat, cited by line; rule-based retrieval, `/v1/onboarding` routes on the shared reviews table and plan limit, per-tenant onboarding questions in the pack (ADR 0012).
- Module 7 Perfil empresa: permissions per area checked in one place (`canAccess`, deny by default, 403 `auth.forbidden` on every module route), OIDC sign-in with jose mapped to tenant memberships, `/v1/profile` and owner-only members routes, migration 0003, a cross-area leak eval in `eval-fast`, and an optional loopback Ollama model behind `ACERVO_LLM=ollama` (ADR 0013).
- MIT license; the repository is public, with gitleaks on pre-commit.
- Model calls are priced with vendored Medidor v1.0.0 (`priceCall`) in modules 1 and 5 (ADR 0011).
- `make lint` fails on a string literal split by a real newline (`scripts/check-split-literals.mjs`).

### Fixed

- Code review C-1..C-7: the processes manual no longer fails on a review row without procedures; reviews saved at the same instant list in save order (SQL `rowid`); Ollama calls abort at 20 s and report `http_<status>`; the local server answers an oversized body with a catalog error; the cross-area leak eval also covers cross-module ids, writes, reminders and the manual.
- Concurrent model calls can no longer overspend the daily AI budget: each call holds a reserve atomically before it runs and settles afterwards (`MeterPort.reserve`, security review S-2).
- The Ollama adapter no longer follows redirects (S-1), and the Worker refuses fake tokens on a non-loopback host (S-5).
- Concurrent reviews can no longer exceed the daily plan limit: the save is a single conditional insert (`ReviewRepository.saveWithinLimit`).
- The OpenAPI `PurchasingReviewInput.today` pattern lost its backslashes (`^d{4}-…`) and rejected every real date; it now reads `^\d{4}-\d{2}-\d{2}$` and a test checks the contract accepts what the API accepts.
