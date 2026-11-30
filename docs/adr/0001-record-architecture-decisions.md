# ADR-0001: Record architecture decisions

- Status: accepted
- Date: 2026-11-29

## Context
- Acervo is built in autonomous mode; Miguel reviews decisions after the fact.
- Decisions must be traceable to a commit and revisable.

## Decision
- We will record each significant decision as `docs/adr/NNNN-<slug>.md` (keystone template, ≤40 lines).
- Decisions Miguel may want to overturn carry the tag `revisable-por-miguel` in the Status line.

## Alternatives
- Decisions only in commit messages — rejected: not discoverable.

## Consequences
- + One place to audit every trade-off.
- − Small writing overhead per decision.
- Revisit when: never (meta-decision).
