# Acervo — state

Last update: 2026-11-30 (module 2 closed: 349/349 green, coverage lines 93.36 %, diff-reviewer PASS)
Phase: F3 — Module 3 Compras e inventario (SPEC done, RED next)

fase-1-cerrada
fase-2-cerrada

## Waiting on Miguel

- Gemini key `GEMINI_API_KEY` for live evals (since 2026-11-29; ref odd/tasks/m1-operations.md T12)
- Cloudflare: Wrangler token, D1/R2, DNS for acervo.josemiguelgomez.dev, first `make deploy` (since 2026-11-29; ref odd/tasks/m1-operations.md T13)
- The 3 files for `04-referencias\acervo\` (folder empty) (since 2026-11-29; ref odd/tasks/m1-operations.md T14)
- Docker authorization (since 2026-11-29; ref odd/tasks/docker-phase.md)
- Messaging provider to send approved reminders (since 2026-11-29; ref odd/tasks/m2-sales.md T11)

## Blocked

none

## Next step

- Module 3: RED tests for `packages/module-purchasing` on `feat/m3-purchasing`.

## Blocks

| Block | Content                                                 | Status      | Verify    |
| ----- | ------------------------------------------------------- | ----------- | --------- |
| M1    | Operaciones: Bolete engine, tenancy, API, local gate    | done        | `make ci` |
| M2    | Ventas y cobranza                                       | done        | `make ci` |
| M3    | Compras e inventario                                    | in-progress | `make ci` |
| M4    | Procesos y manual vivo                                  | pending     | `make ci` |
| M5    | Preguntas al negocio (port only)                        | pending     | `make ci` |
| M6    | Incorporación de personal                               | pending     | `make ci` |
| M7    | Perfil empresa: SSO, permisos por área, Ollama optional | pending     | `make ci` |
