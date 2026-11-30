# Acervo — state

Last update: 2026-11-30 (module 3 closed: 422/422 green, coverage lines 93.97 %, diff-reviewer PASS)
Phase: F4 — Module 4 Procesos y manual vivo (SPEC next)

fase-1-cerrada
fase-2-cerrada
fase-3-cerrada

## Waiting on Miguel

- Gemini key `GEMINI_API_KEY` for live evals (since 2026-11-29; ref odd/tasks/m1-operations.md T12)
- Cloudflare: Wrangler token, D1/R2, DNS for acervo.josemiguelgomez.dev, first `make deploy` (since 2026-11-29; ref odd/tasks/m1-operations.md T13)
- The 3 files for `04-referencias\acervo\` (folder empty) (since 2026-11-29; ref odd/tasks/m1-operations.md T14)
- Docker authorization (since 2026-11-29; ref odd/tasks/docker-phase.md)
- Messaging provider to send approved reminders (since 2026-11-29; ref odd/tasks/m2-sales.md T11)

## Blocked

none

## Next step

- Module 4: SPEC for Procesos y manual vivo on `feat/m4-processes`.

## Blocks

| Block | Content                                                 | Status  | Verify    |
| ----- | ------------------------------------------------------- | ------- | --------- |
| M1    | Operaciones: Bolete engine, tenancy, API, local gate    | done    | `make ci` |
| M2    | Ventas y cobranza                                       | done    | `make ci` |
| M3    | Compras e inventario                                    | done    | `make ci` |
| M4    | Procesos y manual vivo                                  | pending | `make ci` |
| M5    | Preguntas al negocio (port only)                        | pending | `make ci` |
| M6    | Incorporación de personal                               | pending | `make ci` |
| M7    | Perfil empresa: SSO, permisos por área, Ollama optional | pending | `make ci` |
