# ADR-0003: npm workspaces instead of pnpm

- Status: accepted, revisable-por-miguel
- Date: 2026-11-29

## Context
- Profile `saas-fullstack` assumes pnpm (`pnpm exec tsc -b`, lockfile via `pnpm install`).
- On this PC the `pnpm` on PATH is a broken corepack shim (`Cannot find module ...corepack\dist\pnpm.js`).
- Node 26.13 + npm 11.20 work; no Docker, no global tool changes allowed outside the repo.

## Decision
- We will use npm workspaces (`packages/*`, `apps/*`) with `package-lock.json`.
- Typecheck is `npx tsc -b`; all entry points go through `make` so the package manager is swappable.

## Alternatives
- Repair corepack globally — rejected: changes machine state outside the repo.
- Use the user-level pnpm 11.15 binary by absolute path — rejected: not reproducible on other machines.

## Consequences
- + Zero extra tooling; works on a fresh Node install.
- − Deviates from the profile; recorded as a keystone profile request.
- Revisit when: Miguel fixes corepack or prefers pnpm (`pnpm import` converts the lockfile).
