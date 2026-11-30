# Journal

## 2026-11-29

- Done: keystone 2.5.1 already applied (5533a1a). Copied Bolete pure engine from 619b423 into `packages/engine`; 140/140 tests green, typecheck clean. SPEC for module 1; ADRs 0001–0005.
- Failed: pnpm shim broken (E001); four copied suites failed on cwd, fixture and UI coupling (E002–E004); typecheck on UI imports (E005).
- Learned: Bolete's `src/lib` is mostly pure; only the store and server functions couple it to the UI.
- Decisions: [0002](../docs/adr/0002-engine-copied-from-bolete.md), [0003](../docs/adr/0003-npm-workspaces.md), [0004](../docs/adr/0004-d1-shaped-sql-port.md), [0005](../docs/adr/0005-auth-and-tenancy-fakes.md).
- Done (module 1 close): RED b915978, GREEN 65c2c86, api 8e46428, pack bcafe55, local CI cca8ff0. `make ci` green in 0.42 min: 238 tests, coverage lines 92.11 %, 0 leaks, 0 vulnerabilities, semgrep clean. diff-reviewer PASS (no Critical/High). `fase-1-cerrada`.
- Failed: RED typing (E006), TDD lock left after GREEN (E007), seed minute overflow (E008), random-comparator sort (E009), first `make ci` red at format-check (E010).
- Learned: see [LESSONS.md](../LESSONS.md); plan-limit check needs atomicity before real D1 (T15).
- Decisions: [0006](../docs/adr/0006-local-ci-gates.md).
- Done (T15): atomic plan limit via `ReviewRepository.saveWithinLimit` (RED 1818710, GREEN 29799e5, merge 2446149); 249 tests green.
- Done (T16): `make report` builds `docs/development-report.md` and four SVG charts from the devlog (RED a2859fe); retro lives in `devlog/retro.md`.
- Failed: Engram writes return unknown_project (E011); memory is skipped, devlog and LESSONS carry the record.
- Done (module 2 close): SPEC 89e3378, ADR 0008 363e948, RED 7f8e03e, GREEN 3c06bc1 8c84ad1 9976fb5 e2f0cf4 5b374d5. 349 tests green, coverage lines 93.36 %, contracts aligned (11 operations), diff-reviewer PASS. `fase-2-cerrada`.
- Failed: ApiDeps type conflict between M1 fixtures and M2 tests (E013); heredoc escaping in seed edit (E014).
- Learned: see [LESSONS.md](../LESSONS.md).

## 2026-11-30

- Done (module 3 close): RED abb7a08 69293ab, GREEN be1e434 3423c4b 597774d, fix 858115b. `make ci` green in 1.85 min: 422 tests, coverage lines 93.97 %. Fast eval on the labelled fixture: quote precision and recall 1.0 (6/6), fidelity 1.0, suggested SKUs 3/3. Cost per answer 0 USD (rule-based). diff-reviewer PASS. `fase-3-cerrada`.
- Failed: cross-module test assumed ids (E015); heredoc escaping again (E016); unused import red at lint (E017).
- Learned: see [LESSONS.md](../LESSONS.md).
- Decisions: [0009](../docs/adr/0009-purchasing-module-shape.md).
- Done (module 4 close): SPEC a028166, RED 1e97a69 7341713, GREEN 5e80f9a 89da65f 1b8831d 800f961, fixes eab880e 3955332. `make ci` green in 1.47 min: 469 tests, coverage lines 94.32 %. Fast eval on the labelled fixture: 3/3 procedure keys, step precision and recall 1.0 (11/11), quote fidelity 1.0, untranscribed voice notes 1/1. Cost per answer 0 USD (rule-based). Cross-tenant leak tests 0 failures. diff-reviewer PASS. `fase-4-cerrada`.
- Failed: M3 contract pattern without backslashes (E019); deps type again (E020); escaping a third time (E021).
- Learned: see [LESSONS.md](../LESSONS.md).
- Decisions: [0010](../docs/adr/0010-processes-module-shape.md).
- Done (module 5 close): SPEC a34e0cc, RED 9a9d43a, GREEN b3f3e7f. `make ci` green in 1.27 min: 516 tests, coverage lines 94.56 %. Fast eval on the labelled fixture: hit rate 14/14, citation fidelity 1.0 (21 cited rows). Cost per answer 0 USD (rules adapter, metered through Medidor pricing). Cross-tenant leak tests 0 failures. diff-reviewer PASS. `fase-5-cerrada`.
- Failed: escaping a fourth time (E022); deps fixture again (E023); first `make ci` red at format-check, typecheck and coverage.
- Learned: see [LESSONS.md](../LESSONS.md).
- Decisions: [0011](../docs/adr/0011-questions-port-and-medidor-pricing.md).
- Done (module 6 close): SPEC 9ab0d48, RED 4c991b8, GREEN 58b831f. 564 tests green, coverage gates pass. Fast eval on the labelled fixture: hit rate 12/12, step and case quote fidelity 1.0 (32 steps, 15 cases). Cost per answer 0 USD (rule-based). Cross-tenant leak tests 0 failures. diff-reviewer PASS. `fase-6-cerrada`.
- Also: repository public under MIT (c8db425), gitleaks on pre-commit.
- Failed: escaping a fifth time, caught at lint (E024).
- Learned: see [LESSONS.md](../LESSONS.md).
- Decisions: [0012](../docs/adr/0012-onboarding-retrieval-over-the-manual.md).
- Done (module 7 close): SPEC f6e3461, RED 4cb184b, GREEN d34185d. `make ci` green in 1.45 min: 661 tests, coverage lines 94.99 %. Cross-area and cross-tenant leak eval: leak rate 0, reach 1.0. Cost per answer 0 USD (demo LLM; Ollama local, 0 USD). diff-reviewer PASS. `fase-7-cerrada`.
- Failed: contract error enum missing the new codes (E025); RED test read a `beforeAll` value in an `it.each` table (E026).
- Learned: see [LESSONS.md](../LESSONS.md).
- Decisions: [0013](../docs/adr/0013-sso-and-areas.md).
- Done (v1.0.0): security, code and architecture reviews resolved in `docs/reviews/` (ca21960); CHANGELOG 1.0.0 (55be673); `make ci` green on 55be673: 677 tests, coverage lines 95.34 %; annotated tag `v1.0.0` pushed.
- Gap (architecture review A-3): `devlog/phases.jsonl` has one row, F2/M1. M2–M7 have no phase rows: their session tokens and cost were not captured while they ran, and the ledger takes only measured lines, so none were invented. Per-run data for every commit stays in `ci.jsonl`.
