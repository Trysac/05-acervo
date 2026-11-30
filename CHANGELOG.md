# Changelog

All notable changes to this project are documented here (Keep a Changelog, SemVer).

## [Unreleased]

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

### Fixed

- Concurrent reviews can no longer exceed the daily plan limit: the save is a single conditional insert (`ReviewRepository.saveWithinLimit`).
