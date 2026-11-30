# Docker phase

Objective: Everything that needs containers, deferred until Miguel authorizes Docker (protocol §3.0).
Branch: `feat/docker-phase`
Delivery: `git merge --no-ff` to main after `make ci && make up && make e2e`
Runner: `make up && make e2e`

## Specs

- S1 Protocol §3.0: no Docker until authorized; in-memory/file adapters meanwhile
- S2 ADR 0004: D1-shaped SQL port; Postgres only if a backend outgrows D1

## Tasks

| ID  | Task                                                                  | Specs | Route  | Status                                               | Commit |
| --- | --------------------------------------------------------------------- | ----- | ------ | ---------------------------------------------------- | ------ |
| T1  | Authorize Docker for local services                                   | S1    | miguel | needs-miguel (autorizar Docker; RAM estimada: 2 GB)  |        |
| T2  | `workerd`/Miniflare local D1 + R2 smoke test (`make up`)              | S2    | inline | pending                                              |        |
| T3  | Gateway (LiteLLM) container with virtual keys and budget              | S1    | inline | pending                                              |        |
| T4  | e2e against running services (`make e2e`)                             | S1    | inline | pending                                              |        |
