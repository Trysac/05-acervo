# Acervo — state

Last update: 2026-11-30 (module 7 closed: 661/661 green, cross-area leak rate 0 with reach 1.0, coverage lines 94.99 %, diff-reviewer PASS)
Phase: F8 — Definition of done (§9)

fase-1-cerrada
fase-2-cerrada
fase-3-cerrada
fase-4-cerrada
fase-5-cerrada
fase-6-cerrada
fase-7-cerrada

## Waiting on Miguel

- Gemini key `GEMINI_API_KEY` for live evals (since 2026-11-29; ref odd/tasks/m1-operations.md T12)
- Cloudflare: Wrangler token, D1/R2, DNS for acervo.josemiguelgomez.dev, first `make deploy` (since 2026-11-29; ref odd/tasks/m1-operations.md T13)
- The 3 files for `04-referencias\acervo\` (folder empty) (since 2026-11-29; ref odd/tasks/m1-operations.md T14)
- Docker authorization (since 2026-11-29; ref odd/tasks/docker-phase.md)
- Messaging provider to send approved reminders (since 2026-11-29; ref odd/tasks/m2-sales.md T11)
- Speech provider to transcribe voice notes in procedures (since 2026-11-30; ref odd/tasks/m4-processes.md T9)
- Project 34 text-to-SQL engine to replace the rules adapter behind the questions port (since 2026-11-30; ref odd/tasks/m5-questions.md T9)
- Identity provider choice, its client registration and the login flow for `OidcAuth` (since 2026-11-30; ref odd/tasks/m7-profile.md T10)

## Blocked

none

## Next step

- Definition of done (§9): evidence (evidence/2026-11-30/) and `make report` done; security, code and architecture reviews resolved (docs/reviews/); CHANGELOG 1.0.0 and annotated tag v1.0.0 (2026-11-30); v1.0.0 delivered, the rest is needs-miguel. Known gap: devlog/phases.jsonl has only F2/M1 (architecture review A-3).

## Blocks

| Block | Content                                                 | Status | Verify    |
| ----- | ------------------------------------------------------- | ------ | --------- |
| M1    | Operaciones: Bolete engine, tenancy, API, local gate    | done   | `make ci` |
| M2    | Ventas y cobranza                                       | done   | `make ci` |
| M3    | Compras e inventario                                    | done   | `make ci` |
| M4    | Procesos y manual vivo                                  | done   | `make ci` |
| M5    | Preguntas al negocio (port only)                        | done   | `make ci` |
| M6    | Incorporación de personal                               | done   | `make ci` |
| M7    | Perfil empresa: SSO, permisos por área, Ollama optional | done   | `make ci` |

M7 SSO: OIDC verified in tests, not wired to a runtime; real wiring is needs-miguel (identity provider, odd/tasks/m7-profile.md T10).
