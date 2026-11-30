# M5 Preguntas al negocio

Objective: cited answers to business questions through an engine port (rules adapter today, project 34 later); model calls priced with vendored Medidor v1.0.0 (ADR 0011).
Branch: `feat/m5-questions`
Delivery: `git merge --no-ff` to main after `make ci`
Runner: `make ci`

## Specs

- S1 SPEC.md M5-R1: Medidor pricing adapter
- S2 SPEC.md M5-R2–R6, R9: rules engine, labelled eval
- S3 SPEC.md M5-R7–R8, R10: use case, API, tenancy, shared plan limit, seed pack

## Tasks

| ID  | Task                                              | Specs | Route     | Status  | Commit          |
| --- | ------------------------------------------------- | ----- | --------- | ------- | --------------- |
| T1  | Vendored Medidor + `priceCall`, module 1 switched | S1    | inline    | done    | 9a9d43a b3f3e7f |
| T2  | Rules engine + labelled eval                      | S2    | inline    | done    | 9a9d43a b3f3e7f |
| T3  | `runQuestionsReview`                              | S3    | inline    | done    | 9a9d43a b3f3e7f |
| T4  | API routes + OpenAPI + contract tests             | S3    | inline    | done    | 9a9d43a b3f3e7f |
| T5  | Pack `preguntas.txt`                              | S3    | inline    | done    | b3f3e7f         |
| T6  | Coverage gate, typecheck wiring, `make ci`        | S3    | inline    | done    | b3f3e7f         |
| T7  | test-runner + diff-reviewer PASS                  | S3    | delegated | done    | b3f3e7f         |
| T8  | Close: STATE, LESSONS, merge, push                | S3    | inline    | done    | close commit    |
| T9  | Project 34 text-to-SQL adapter behind the port    | S2    | user      | blocked | -               |
