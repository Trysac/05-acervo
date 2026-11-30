# M2 Ventas y cobranza

Objective: debtors, payment promises and approved reminder drafts per tenant, rule-based (ADR 0008).
Branch: `feat/m2-sales`
Delivery: `git merge --no-ff` to main after `make ci`
Runner: `make ci`

## Specs

- S1 SPEC.md M2-R1–R2: ledger parser and debtors with aging
- S2 SPEC.md M2-R3–R4, R10: payment promises from the chat, labelled eval
- S3 SPEC.md M2-R5–R8: reminder drafts, approval, tenancy and soft delete
- S4 SPEC.md M2-R9, R11: shared plan limit, seed pack

## Tasks

| ID  | Task                                            | Specs | Route  | Status       | Commit |
| --- | ----------------------------------------------- | ----- | ------ | ------------ | ------ |
| T1  | Ledger parser + debtors                         | S1    | inline | in-progress  |        |
| T2  | Payment promises + labelled eval                | S2    | inline | pending      |        |
| T3  | Reminder drafts from catalogs                   | S3    | inline | pending      |        |
| T4  | ReminderRepository memory + SQL, migration 0002 | S3    | inline | pending      |        |
| T5  | `runSalesReview` use case                       | S4    | inline | pending      |        |
| T6  | API routes + OpenAPI + contract tests           | S3    | inline | pending      |        |
| T7  | Pack `ledger.csv` + `cobranza.txt`              | S4    | inline | pending      |        |
| T8  | Coverage gate, typecheck wiring, `make ci`      | S4    | inline | pending      |        |
| T9  | test-runner + diff-reviewer PASS                | S4    | agent  | pending      |        |
| T10 | Close: STATE, LESSONS, merge, push              | S4    | inline | pending      |        |
| T11 | Messaging provider to send approved reminders   | S3    | user   | needs-miguel |        |
