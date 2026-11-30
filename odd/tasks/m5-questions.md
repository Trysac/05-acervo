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

| ID  | Task                                              | Specs | Route     | Status      | Commit |
| --- | ------------------------------------------------- | ----- | --------- | ----------- | ------ |
| T1  | Vendored Medidor + `priceCall`, module 1 switched | S1    | inline    | in-progress | -      |
| T2  | Rules engine + labelled eval                      | S2    | inline    | pending     | -      |
| T3  | `runQuestionsReview`                              | S3    | inline    | pending     | -      |
| T4  | API routes + OpenAPI + contract tests             | S3    | inline    | pending     | -      |
| T5  | Pack `preguntas.txt`                              | S3    | inline    | pending     | -      |
| T6  | Coverage gate, typecheck wiring, `make ci`        | S3    | inline    | pending     | -      |
| T7  | test-runner + diff-reviewer PASS                  | S3    | delegated | pending     | -      |
| T8  | Close: STATE, LESSONS, merge, push                | S3    | inline    | pending     | -      |
| T9  | Project 34 text-to-SQL adapter behind the port    | S2    | user      | blocked     | -      |
