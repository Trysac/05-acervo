# Acervo — state

Last update: 2026-11-29 (module 1 closed: 238/238 green, `make ci` green, diff-reviewer PASS)
Phase: F2 — Module 2 Ventas y cobranza (next)

fase-1-cerrada

## Waiting on Miguel

- Gemini key `GEMINI_API_KEY` for live evals (since 2026-11-29; ref odd/tasks/m1-operations.md T12)
- Cloudflare: Wrangler token, D1/R2, DNS for acervo.josemiguelgomez.dev, first `make deploy` (since 2026-11-29; ref odd/tasks/m1-operations.md T13)
- The 3 files for `04-referencias\acervo\` (folder empty) (since 2026-11-29; ref odd/tasks/m1-operations.md T14)
- Docker authorization (since 2026-11-29; ref odd/tasks/docker-phase.md)

## Blocked

none

## Next step

- Module 2 Ventas y cobranza: SPEC section, RED suite on branch `feat/m2-sales`.
- Before real D1: atomic plan-limit check (odd/tasks/m1-operations.md T15).

## Blocks

| Block | Content                                                        | Status      | Verify                              |
| ----- | -------------------------------------------------------------- | ----------- | ----------------------------------- |
| M1    | Operaciones: Bolete engine, tenancy, API, local gate           | done        | `make ci`                           |
| M2    | Ventas y cobranza                                              | pending     | `make ci`                           |
| M3    | Compras e inventario                                           | pending     | `make ci`                           |
| M4    | Procesos y manual vivo                                         | pending     | `make ci`                           |
| M5    | Preguntas al negocio (port only)                               | pending     | `make ci`                           |
| M6    | Incorporación de personal                                      | pending     | `make ci`                           |
| M7    | Perfil empresa: SSO, permisos por área, Ollama optional        | pending     | `make ci`                           |
