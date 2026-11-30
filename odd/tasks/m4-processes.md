# M4 Procesos y manual vivo

Objective: versioned step-by-step procedures per tenant from team chats, cited, rule-based (ADR 0010).
Branch: `feat/m4-processes`
Delivery: `git merge --no-ff` to main after `make ci`
Runner: `make ci`

## Specs

- S1 SPEC.md M4-R1–R3, R8: procedure extraction, labelled eval
- S2 SPEC.md M4-R4–R5: manual and versions
- S3 SPEC.md M4-R6–R7, R9: API, tenancy, shared plan limit, seed pack

## Tasks

| ID  | Task                                                           | Specs | Route     | Status       | Commit  |
| --- | -------------------------------------------------------------- | ----- | --------- | ------------ | ------- |
| T1  | Procedure extraction + labelled eval                           | S1    | inline    | done         | 5e80f9a |
| T2  | Manual and versions                                            | S2    | inline    | done         | 5e80f9a |
| T3  | `runProcessesReview`, `getManual`                              | S2    | inline    | done         | 5e80f9a |
| T4  | API routes + OpenAPI + contract tests                          | S3    | inline    | done         | 89da65f |
| T5  | Pack `procesos.txt`                                            | S3    | inline    | done         | 1b8831d |
| T6  | Coverage gate, typecheck wiring, `make ci`                     | S3    | inline    | done         | 800f961 |
| T7  | test-runner + diff-reviewer PASS                               | S3    | delegated | done         | db32c8b |
| T8  | Close: STATE, LESSONS, merge, push                             | S3    | inline    | done         | close   |
| T9  | Audio transcription (speech provider)                          | S1    | user      | needs-miguel | -       |
| T10 | Order same-millisecond reviews by save sequence, not random id | S2    | inline    | pending      | -       |
