# M6 Incorporación de personal

Objective: a new employee's question answered with the tenant's manual procedure and real cases from the team chat, cited by line (ADR 0012).
Branch: `feat/m6-onboarding`
Delivery: `git merge --no-ff` to main after `make ci`
Runner: `make ci`

## Specs

- S1 SPEC.md M6-R1–R4, R7: retrieval, cases, labelled eval
- S2 SPEC.md M6-R5–R6, R8: use case, API, tenancy, shared plan limit, seed pack

## Tasks

| ID  | Task                                          | Specs | Route     | Status      | Commit |
| --- | --------------------------------------------- | ----- | --------- | ----------- | ------ |
| T1  | Retrieval + `isProcedureLine` + labelled eval | S1    | inline    | in-progress | -      |
| T2  | `runOnboardingReview`                         | S2    | inline    | pending     | -      |
| T3  | API routes + OpenAPI + contract tests         | S2    | inline    | pending     | -      |
| T4  | Pack `incorporacion.txt`                      | S2    | inline    | pending     | -      |
| T5  | Coverage gate, typecheck wiring, `make ci`    | S2    | inline    | pending     | -      |
| T6  | test-runner + diff-reviewer PASS              | S2    | delegated | pending     | -      |
| T7  | Close: STATE, LESSONS, merge, push            | S2    | inline    | pending     | -      |
| T8  | Live ranker or generated answer behind a port | S1    | user      | blocked     | -      |
