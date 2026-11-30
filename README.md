# Acervo

Company brain for small LATAM businesses: turns WhatsApp chats, spreadsheets and the owner's
know-how into rules, processes and cited answers, one module at a time.

> Status: module 1 (Operaciones) in progress. MIT — see [LICENSE](LICENSE).

## Modules

| #   | Module                                                                          | Status      |
| --- | ------------------------------------------------------------------------------- | ----------- |
| 1   | Operaciones — contradictions, oversold stock, overdue deliveries, open promises | in progress |
| 2   | Ventas y cobranza                                                               | pending     |
| 3   | Compras e inventario                                                            | pending     |
| 4   | Procesos y manual vivo                                                          | pending     |
| 5   | Preguntas al negocio (port)                                                     | pending     |
| 6   | Incorporación de personal                                                       | pending     |
| 7   | Perfil empresa — SSO, permissions per area                                      | pending     |

Niches are packs under `packs/<niche>/` (first: `distribuidora`). Demo data is synthetic
(Distribuidora Andina) and generated with a fixed seed.

## Run locally (no Docker, no keys)

```sh
npm ci
make doctor   # explains what is missing
make ci       # full local gate (< 10 min)
```

Runs in `local-lite` mode: embedded SQLite, fake auth, demo LLM adapter with recorded responses.

## Public repository

This repository is public and open source (MIT). Commits, fixtures, seeds, devlog and logs hold no
secrets, no personal paths and no real client data: every tenant, name and figure is fictional.
`gitleaks` runs on pre-commit (`.githooks/pre-commit`) and in `make ci`.

## Architecture

Hexagonal: `packages/engine` (pure domain, copied from Bolete — ADR 0002), `packages/core`
(tenancy, auth, metering, i18n ports), `packages/module-*` (use cases), `apps/api`
(Cloudflare Workers `fetch` handler). Decisions in [docs/adr](docs/adr).
