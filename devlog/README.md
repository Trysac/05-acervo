# devlog — how Acervo was built

This folder follows the `devlog.v1` schema of the portfolio protocol (§4). Every line is measured;
anything estimated carries `"estimated": true` and the method. Dates are ISO 8601 with `-05:00`.

| File             | Content                                                         | Written by                  |
| ---------------- | --------------------------------------------------------------- | --------------------------- |
| `sessions.jsonl` | One line per work session (time, phase, tokens, tests, commits) | the agent, at session close |
| `errors.jsonl`   | One line per error, failure or rework that cost time            | the agent, when fixed       |
| `phases.jsonl`   | One line per closed phase / module                              | the agent, at phase close   |
| `ci.jsonl`       | One line per local validation (`make ci`, `make eval`, ...)     | `scripts/run-target.mjs`    |
| `journal.md`     | Daily diary: done, failed, learned, decisions (links ADRs)      | the agent                   |

## Report

```sh
make report
```

`scripts/devlog-report.mjs` aggregates the JSONL files into `docs/development-report.md` with SVG
charts under `docs/img/devlog/` (no external services). The section "What worked and what we
would improve" comes from `devlog/retro.md`, written by hand.

## Token source

Tokens come from `npx ccusage@latest session --json`; cost is API-equivalent
(`"cost_basis": "api-equivalent"`). When not measurable: `"token_source": "unavailable"`, no numbers.
