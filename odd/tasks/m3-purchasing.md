# M3 Compras e inventario

Objective: replenishment suggestions per tenant from sales and supplier lead times, cited, rule-based (ADR 0009).
Branch: `feat/m3-purchasing`
Delivery: `git merge --no-ff` to main after `make ci`
Runner: `make ci`

## Specs

- S1 SPEC.md M3-R1: inventory and sales parsers
- S2 SPEC.md M3-R3–R4, R8: supplier lead-time quotes, labelled eval
- S3 SPEC.md M3-R2, R5: demand and replenishment
- S4 SPEC.md M3-R6–R7, R9: API, tenancy, shared plan limit, seed pack

## Tasks

| ID  | Task                                       | Specs | Route     | Status | Commit  |
| --- | ------------------------------------------ | ----- | --------- | ------ | ------- |
| T1  | Inventory + sales parsers                  | S1    | inline    | done   | be1e434 |
| T2  | Lead-time quotes + labelled eval           | S2    | inline    | done   | be1e434 |
| T3  | Demand + replenishment                     | S3    | inline    | done   | be1e434 |
| T4  | `runPurchasingReview` use case             | S4    | inline    | done   | be1e434 |
| T5  | API routes + OpenAPI + contract tests      | S4    | inline    | done   | 3423c4b |
| T6  | Pack `inventario.csv`, `ventas.csv`, chat  | S4    | inline    | done   | 597774d |
| T7  | Coverage gate, typecheck wiring, `make ci` | S4    | inline    | done   | 092a7e3 |
| T8  | test-runner + diff-reviewer PASS           | S4    | delegated | done   | 092a7e3 |
| T9  | Close: STATE, LESSONS, merge, push         | S4    | inline    | done   | merge   |
