# ADR-0004: D1-shaped SQL port, tested on node:sqlite

- Status: accepted
- Date: 2026-11-29

## Context
- Target runtime is Cloudflare Workers + D1 (SQLite dialect). No Docker, no Wrangler token yet (needs-miguel).
- Tenancy must be proven by isolation tests on a real SQL engine, not only in memory.
- Node 26 ships `node:sqlite` (synchronous, embedded).

## Decision
- We will define `SqlDatabase` with the subset of the D1 API we use (`prepare(sql).bind(...).run/all/first`).
- Adapters: `D1Database` passes through unchanged in Workers; `nodeSqlite(path|":memory:")` wraps `node:sqlite` for tests and `local-lite`.
- Migrations live in `migrations/NNNN-*.sql`, forward-only, applied in order and recorded in `_migrations`.
- Every repository query includes `tenant_id = ?` bound from the session tenant.

## Alternatives
- Miniflare/workerd for D1 locally — rejected for now: heavy dependency; can be added in docker-phase/deploy block.
- Postgres via Docker — rejected: Docker not authorized (`odd/tasks/docker-phase.md`).

## Consequences
- + Same SQL runs in tests and in D1; isolation tests hit a real engine.
- − `node:sqlite` is sync; the port is async so both fit, with small overhead.
- Revisit when: Wrangler token arrives (add a `wrangler d1 execute --local` smoke test).
