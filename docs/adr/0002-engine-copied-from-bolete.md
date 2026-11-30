# ADR-0002: Engine copied from Bolete 619b423

- Status: accepted
- Date: 2026-11-29

## Context
- Module 1 (Operaciones) is Bolete. Source: `Trysac/bolete-operations-agent`, main `619b423` (185/185 vitest, including UI tests).
- Bolete mixes a pure engine with TanStack Start/Lovable UI, React stores and server functions.
- The kickoff brief requires a copy (not a submodule) and Bolete stays untouched.

## Decision
- We will copy only the framework-free domain into `packages/engine/`:
  `src/engine/*` (incl. prompts), `src/data/*`, `evals/`, `public/demo/andina-chat-media.zip`, 26 pure `src/lib/*` modules, 29 pure test files.
- Not copied (UI/runtime-coupled): `lib/app-state`, `speech`, `use-today`, `utils`, `*.functions.ts`, `lovable-error-reporting`, `error-capture`, `error-page`, `pwa`, `tour`, `review` (orchestrator bound to app-state + server functions; replaced by `packages/module-operations`).
- Tests not copied: all `.tsx` tests, `aliases`, `app-state`, `delete-data`, `design-v4`, `pwa`, `pwa-register`, `speech`, DOM `setup.ts`.
- Edits to copied code:
  - `lib/exports.ts`: removed `downloadText` (uses `document`).
  - `lib/pending.ts`: `DecisionStatus` type inlined (was imported from `app-state`).
  - `test/history.test.ts`: removed describes "previous review snapshot (R18)" and "Desde tu última revisión (R18)" (React/app-state).
  - `test/review-history.test.ts`: removed describe "persisting reviews (T31, R34)" (app-state).
- Result: 29 files, 140/140 tests green in Acervo (`npx vitest run --project engine`).
- Engine user-facing copy stays Spanish as inherited; new Acervo code uses EN/ES catalogs.

## Alternatives
- Git submodule / npm package from Bolete — rejected by the kickoff brief (Bolete frozen, independent evolution).
- Copy everything and stub React — rejected: drags TanStack/Lovable into a Workers backend.

## Consequences
- + Engine is pure TS, runs in Node and Workers, testable without DOM.
- − Fixes in Bolete must be ported by hand; origin commit recorded here.
- − 45 Bolete tests (UI/store) have no counterpart until the Acervo UI block.
- Revisit when: the Acervo UI block starts (port UI tests against the new UI).
