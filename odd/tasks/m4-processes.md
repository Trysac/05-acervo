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

| ID  | Task                                       | Specs | Route     | Status       | Commit |
| --- | ------------------------------------------ | ----- | --------- | ------------ | ------ |
| T1  | Procedure extraction + labelled eval       | S1    | inline    | in-progress  | -      |
| T2  | Manual and versions                        | S2    | inline    | pending      | -      |
| T3  | `runProcessesReview`, `getManual`          | S2    | inline    | pending      | -      |
| T4  | API routes + OpenAPI + contract tests      | S3    | inline    | pending      | -      |
| T5  | Pack `procesos.txt`                        | S3    | inline    | pending      | -      |
| T6  | Coverage gate, typecheck wiring, `make ci` | S3    | inline    | pending      | -      |
| T7  | test-runner + diff-reviewer PASS           | S3    | delegated | pending      | -      |
| T8  | Close: STATE, LESSONS, merge, push         | S3    | inline    | pending      | -      |
| T9  | Audio transcription (speech provider)      | S1    | user      | needs-miguel | -      |
