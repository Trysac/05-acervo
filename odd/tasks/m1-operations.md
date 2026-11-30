# M1 Operaciones

Objective: Bolete engine inside Acervo behind a multi-tenant API, with local gate and devlog.
Branch: `feat/m1-operations`
Delivery: `git merge --no-ff` to main after `make ci`
Runner: `make ci`

## Specs

- S1 Ficha §3.1: copy engine from Bolete 619b423 with its tests (ADR 0002)
- S2 SPEC.md R2–R4: session-only tenancy, isolation per table/endpoint
- S3 SPEC.md R5–R9: operations review, demo LLM, meter, budget, plan limits
- S4 SPEC.md R10–R13: i18n catalogs, input errors, seed pack, OpenAPI contract
- S5 Protocol §3.4 / §4: `make ci`, pre-push hook, devlog.v1

## Tasks

| ID  | Task                                                   | Specs | Route  | Status       | Commit |
| --- | ------------------------------------------------------ | ----- | ------ | ------------ | ------ |
| T1  | Copy engine + suites (140/140)                         | S1    | inline | done         |        |
| T2  | i18n catalogs, `t`, AppError                           | S4    | inline | pending      |        |
| T3  | AuthPort + FakeAuth + session                          | S2    | inline | pending      |        |
| T4  | ReviewRepository memory + SQL, isolation suite         | S2    | inline | pending      |        |
| T5  | MeterPort (OTel GenAI) + daily budget                  | S3    | inline | pending      |        |
| T6  | Operations use case + demo LLM adapter                 | S3    | inline | pending      |        |
| T7  | API handler + OpenAPI contract tests                   | S2 S4 | inline | pending      |        |
| T8  | `packs/distribuidora` + seed script                    | S4    | inline | pending      |        |
| T9  | Makefile, run-target, hooks, doctor, devlog report     | S5    | inline | pending      |        |
| T10 | test-runner + diff-reviewer PASS                       | S5    | agent  | pending      |        |
| T11 | Close: STATE, LESSONS, merge, push                     | S5    | inline | pending      |        |
| T12 | Gemini key; verify `make doctor && make eval-live`     | S3    | miguel | needs-miguel |        |
| T13 | Cloudflare token, D1/R2, DNS, first `make deploy`      | S5    | miguel | needs-miguel |        |
| T14 | Provide 3 files for `04-referencias\acervo\`           | S1    | miguel | needs-miguel |        |
