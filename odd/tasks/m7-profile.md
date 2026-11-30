# M7 Perfil empresa

Objective: sign-in with the company's identity provider and permissions per area, checked in one place, plus an optional local model (ADR 0013).
Branch: `feat/m7-profile`
Delivery: `git merge --no-ff` to main after `make ci`
Runner: `make ci`

## Specs

- S1 SPEC.md M7-R1, R3, R4: access rule, OIDC verification, memberships
- S2 SPEC.md M7-R2, R5, R6, R8: API check, profile and members routes, leak eval, seed pack
- S3 SPEC.md M7-R7: optional Ollama adapter

## Tasks

| ID  | Task                                               | Specs | Route     | Status       | Commit |
| --- | -------------------------------------------------- | ----- | --------- | ------------ | ------ |
| T1  | Access rule, `Session` fields, `FakeUser` areas    | S1    | inline    | in-progress  | -      |
| T2  | Migration 0003, repositories, `OidcAuth`           | S1    | inline    | pending      | -      |
| T3  | Handler check, profile and members routes, OpenAPI | S2    | inline    | pending      | -      |
| T4  | Cross-area leak eval                               | S2    | inline    | pending      | -      |
| T5  | `OllamaLlm` and `ACERVO_LLM` wiring                | S3    | inline    | pending      | -      |
| T6  | Pack member tokens                                 | S2    | inline    | pending      | -      |
| T7  | Coverage gate, typecheck, `make ci`                | S2    | inline    | pending      | -      |
| T8  | test-runner + diff-reviewer PASS                   | S2    | delegated | pending      | -      |
| T9  | Close: STATE, LESSONS, merge, push                 | S2    | inline    | pending      | -      |
| T10 | Identity provider choice, client and login flow    | S1    | user      | needs-miguel | -      |
