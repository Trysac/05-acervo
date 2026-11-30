# Lessons

## Module 1 — Operaciones (2026-11-29)

- Don't leave `.claude/.tdd-green` after GREEN → remove it in the GREEN commit (E007).
- Don't sort with a random comparator → Fisher-Yates over a seeded PRNG; the pack test compares `buildPack` output with the committed files (E009).
- Seed minute counters can overflow (9:63) → keep generated clock values inside 0–59 and let the pack test catch drift (E008).
- Don't run `make ci` on unformatted new scripts → `make format` first; the pre-push hook is the backstop (E010).
- Copied suites assumed Bolete's root and UI → chdir setupFile per package, copy fixtures with the engine, drop UI-coupled suites at the copy boundary (E002–E005, ADR 0002).
- Plan-limit check runs before save: two concurrent requests can each pass and exceed the limit by one. Real D1 needs an atomic check (conditional INSERT or counter row); tracked as T15 (diff-reviewer, Medium). Fixed by `saveWithinLimit` (one conditional `INSERT … SELECT … WHERE count < limit`); the early count stays only to spare the LLM call.
- v8 counts every `??` and optional chain as a branch → gate branches lower than lines (ADR 0006).
- Don't rerun `make ci` in pre-push for a commit that only adds its ledger line → `make push` + `scripts/pre-push.mjs` (ADR 0007, E012).
- Engram write tools refuse `05-acervo` (unknown_project) though `mem_current_project` detects it → keep LESSONS and devlog as the record; don't guess another project (E011).

## Module 2 — Ventas y cobranza (2026-11-30)

- A new required dep on a shared deps type breaks earlier fixtures → make it optional at the boundary (`ApiDeps.sales?`) and expose a narrowed type (`SalesApiDeps`) for the module that needs it (E013).
- Don't write TS string escapes through a Python heredoc → `\n` collapses to a real newline; use Edit for escaped literals (E014).
- New catalog keys must also go into the OpenAPI `Error.code` enum: `make contracts` compares both directions.
- Money and dates use `Intl` with es-PE / en-US and PEN; tenant currency is fixed until tenants carry one (ADR 0008).
- Extra seed data drawn from its own PRNG keeps earlier pack files byte-identical.

## Module 3 — Compras e inventario (2026-11-30)

- Don't assume generated ids in cross-module tests (sales reviews consume ids for reminders) → read ids from the POST responses (E015).
- Don't edit TS escapes through a Python heredoc, again (E016, repeat of E014) → Write or Edit tool for any file with escaped literals; a repeat means a hook is next.
- Run `npm run -s lint` before `make ci` after moving helpers between files: an unused import cost one red run (E017).
- Compute replenishment in integer hundredths: `ceil` over float products lands one unit high.
- Do not edit keystone-managed files (CLAUDE.md, AGENTS.md, .claude/rules/00-profile.md, tenancy.md, billing-auth.md): `sync-all.py verify --no-user` pins their sha. Put repo-only instructions in an unmanaged `.claude/rules/*.md` instead (E018).

## Module 4 — Procesos y manual vivo (2026-11-30)

- Don't trust a generated contract pattern without a real body → feed the body the API accepts to `expectSchema`; a dropped backslash made `today` reject every date for a whole module (E019).
- A new module joining the all-modules deps type breaks older suites → each older suite types its deps with the narrowed type of its own modules (`PurchasingApiDeps`, E020, repeat of E013).
- Escapes through a Python heredoc or a sed replacement, a third time (E021) → any TS line with `\n` or regex backslashes goes through Edit or Write only. The next repeat gets a pre-commit check instead of a lesson.
- Versions derived from stored reviews need a total save order: same-millisecond saves fall back to random ids (T10).

## Module 5 — Preguntas al negocio (2026-11-30)

- Escapes through a Python heredoc, a fourth time (E022) → `make lint` now runs `scripts/check-split-literals.mjs`; the lesson became a check.
- A new required field in the all-modules deps type breaks older suites that build it whole (E023, repeat of E020) → add the field to every fixture in the same commit, found with `make typecheck` before `make ci`.
- Vendored third-party code drags coverage under the gate → exclude `packages/*/src/vendor/**` and pin it by hash instead (ADR 0011).

## Module 6 — Incorporación de personal (2026-11-30)

- Escapes through a Python heredoc, a fifth time, in a test file (E024) → the split-literal check caught it at lint; Edit or Write stays the only route for TS strings with backslashes.
- Retrieval over a typed manual needs no LLM to start: a stem overlap with title weight 2 hit 12/12 on the labelled set, so the generated answer waits behind a port (T8).

## Module 7 — Perfil empresa (2026-11-30)

- New error codes need the contract's `Error.code` enum too: 32 area-check tests failed on schema, not on behaviour (E025). Add the code to errors, catalogs and the contract in one edit.
- An `it.each` table is built before `beforeAll` runs → a value set in `beforeAll` is undefined in the table; pass a flag and read the value inside the test (E026).
