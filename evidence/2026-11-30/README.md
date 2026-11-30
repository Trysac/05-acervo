# Evidence — 2026-11-30 (definition of done, protocol §9.1)

Commit under test: `db8af91` (main, after merging module 7). Local run, no containers, no keys.

| File            | Command     | Result                                                                  |
| --------------- | ----------- | ----------------------------------------------------------------------- |
| `make-ci.log`   | `make ci`   | 661/661 tests green, coverage lines 94.99 % (2030/2137), gitleaks clean |
| `make-eval.log` | `make eval` | every module eval passes its gate (figures below)                       |

Logs are ANSI-stripped; the absolute checkout path is replaced with `<repo>`.

## Module figures

| Module           | Eval                      | Figure                                     |
| ---------------- | ------------------------- | ------------------------------------------ |
| M1 Operaciones   | contradiction (dev split) | precision 1.0, recall 1.0 (v1 and v2)      |
| M2 Ventas        | collections               | precision and recall ≥ 0.9, fidelity 1.0   |
| M3 Compras       | quotes                    | precision and recall 1.0 (6/6), SKUs 3/3   |
| M4 Procesos      | steps                     | precision and recall 1.0 (11/11), keys 3/3 |
| M5 Preguntas     | rules adapter             | hit rate 14/14, citation fidelity 1.0      |
| M6 Incorporación | onboarding answers        | hit rate 12/12, citation fidelity 1.0      |
| M7 Perfil        | cross-area leak           | leak rate 0 over 288 calls, reach 1.0      |

## Cost

0 USD per answer on the rule-based and recorded-demo paths. Live model cost (Gemini) is not measured: it needs `GEMINI_API_KEY` (needs-miguel, see STATE.md).

## Not covered

Docker phase (`odd/tasks/docker-phase.md`) and deploy: both wait on Miguel.
