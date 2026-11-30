# ADR-0006: Local CI gates (`make ci`)

- Status: accepted
- Date: 2026-11-29

## Context
- Protocol §3.4 forbids GitHub Actions. All validation is local, in under 10 minutes, and each run appends a line to `devlog/ci.jsonl`.
- SPEC R14 requires format, lint, types, tests with coverage (domain ≥ 90 %, total ≥ 80 %), contracts, gitleaks, dependency audit and fast evals.
- `packages/engine` is a copy of Bolete 619b423 (ADR 0002) and must stay diffable against it.

## Decision
- `Makefile` is the only entry point. `make ci` calls `scripts/run-target.mjs`, which runs each step as `make -s <step>`, stops at the first failure and appends `{type, at, branch, sha, target, conclusion, minutes, failed_step, tests_total, tests_failed}` to `devlog/ci.jsonl`. Test counts come from the vitest JSON reporter (`.build/vitest.json`).
- Coverage gates in `vitest.config.ts`:
  - total: lines, statements and functions ≥ 80 %; branches ≥ 75 %;
  - domain (`packages/engine/src/engine`, `packages/core/src`, `packages/module-operations/src`): lines, statements and functions ≥ 90 %; branches ≥ 80 %.
  - Branches are gated lower because v8 counts every `??` default and optional chain as a branch. Measured at adoption: total branches 78.5 %, domain branches 83–91 %.
- Prettier checks only `*.{ts,mjs,js,json}` at width 100. It skips `packages/engine/` (ADR 0002), the seed output, the JSONL ledgers and the tracking Markdown/YAML (seguimiento-v2 shape).
- ESLint uses the typescript-eslint recommended rules. `no-irregular-whitespace` skips regexes, because the engine strips the BOM and invisible marks with literal characters.
- SAST runs semgrep with local rules (`.semgrep/rules.yml`, offline):
  - SQL only in `packages/core` repositories, and queries on tenant tables must filter by `tenant_id`;
  - no `eval` or `new Function`;
  - no raw exception text in API responses.
- `make contracts` checks `contracts/openapi.json` statically: 3.1, schemas compile, `$ref`s resolve, unique operationIds, explicit security plus 401, and error codes aligned with the en/es catalogs. Response bodies are validated by the api contract tests.
- `.githooks/pre-push` runs `make ci`; `make setup` sets the repo-local `core.hooksPath`.

## Alternatives
- Husky / lint-staged: rejected, because it adds dependencies for one hook.
- Semgrep registry rulesets (`p/typescript`): rejected for `make ci`, because they need the network and are not tuned to the tenancy rule. They can be run by hand.
- Gating branches at 80 % in total: rejected for now; it would mean writing tests for `??` fallbacks in copied engine code.

## Consequences
- + One command, offline except `npm audit`. Every run is measured in `devlog/ci.jsonl`.
- − `npm audit` needs the network; offline it fails the run (recorded as `failed_step: audit`).
- − Semgrep must be installed per machine; `make doctor` reports it.
