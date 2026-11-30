# Acervo — state

Last update: 2026-11-30 (module 6 closed: 564/564 green, eval hit rate 12/12, quote fidelity 1.0, diff-reviewer PASS; repo public under MIT)
Phase: F7 — Module 7 Perfil empresa (build)

fase-1-cerrada
fase-2-cerrada
fase-3-cerrada
fase-4-cerrada
fase-5-cerrada
fase-6-cerrada

## Waiting on Miguel

- Gemini key `GEMINI_API_KEY` for live evals (since 2026-11-29; ref odd/tasks/m1-operations.md T12)
- Cloudflare: Wrangler token, D1/R2, DNS for acervo.josemiguelgomez.dev, first `make deploy` (since 2026-11-29; ref odd/tasks/m1-operations.md T13)
- The 3 files for `04-referencias\acervo\` (folder empty) (since 2026-11-29; ref odd/tasks/m1-operations.md T14)
- Docker authorization (since 2026-11-29; ref odd/tasks/docker-phase.md)
- Messaging provider to send approved reminders (since 2026-11-29; ref odd/tasks/m2-sales.md T11)
- Speech provider to transcribe voice notes in procedures (since 2026-11-30; ref odd/tasks/m4-processes.md T9)
- Project 34 text-to-SQL engine to replace the rules adapter behind the questions port (since 2026-11-30; ref odd/tasks/m5-questions.md T9)

## Blocked

none

## Next step

- Module 7: RED tests for the area check, OIDC, memberships and the profile API on `feat/m7-profile` (ADR 0013).

## Blocks

| Block | Content                                                 | Status  | Verify    |
| ----- | ------------------------------------------------------- | ------- | --------- |
| M1    | Operaciones: Bolete engine, tenancy, API, local gate    | done    | `make ci` |
| M2    | Ventas y cobranza                                       | done    | `make ci` |
| M3    | Compras e inventario                                    | done    | `make ci` |
| M4    | Procesos y manual vivo                                  | done    | `make ci` |
| M5    | Preguntas al negocio (port only)                        | done    | `make ci` |
| M6    | Incorporación de personal                               | done    | `make ci` |
| M7    | Perfil empresa: SSO, permisos por área, Ollama optional | in-progress | `make ci` |
