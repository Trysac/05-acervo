# ADR-0005: Session-only tenancy with a fake AuthPort

- Status: accepted
- Date: 2026-11-29

## Context
- Real SSO belongs to module 7; modules 1–6 still need tenant isolation now.
- Rule: tenant id comes from the session, never from body or query.

## Decision
- We will expose `AuthPort.resolve(bearerToken) → Session | null` and build a `TenantContext` only from it.
- `local-lite` and tests use `FakeAuth` with a static token → session map loaded from the seed pack.
- Plans (`free`, `pro`) and their limits live server-side in `packages/core/src/plans.ts`.

## Alternatives
- Pass tenant in a header — rejected: spoofable, violates the tenancy rule.

## Consequences
- + Module 7 swaps the adapter without touching handlers.
- − Fake tokens are not secrets; `local-lite` must never be deployed publicly (doctor checks `ACERVO_MODE`).
- Revisit when: module 7 (SSO).
