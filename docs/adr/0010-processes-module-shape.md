# ADR-0010: Module 4 derives the manual and its versions from stored reviews

- Status: accepted
- Date: 2026-11-30

## Context

- Module 4 (Procesos y manual vivo) turns chat explanations into step-by-step procedures, versioned (doc 32 §2).
- How-to messages in a team chat carry lexical signals: a title line ("Procedimiento: cierre de caja") and numbered or ordinal steps ("1.", "luego", "por último").
- Voice notes cannot be read without a speech provider; the Gemini key is needs-miguel.

## Decision

- Deterministic rules, no `LlmPort`, no meter; `costUsd: 0`, `source: "live"` (as ADRs 0008–0009).
- Procedures live in the review body (`reviews` table, `module: "processes"`). No new table or migration.
- The manual and every `version` are a fold over the tenant's non-deleted processes reviews in `(createdAt, id)` order: the version grows when the normalised step texts change. Nothing stores a counter.
- Media messages inside a procedure are cited as `untranscribed`, not guessed.

## Alternatives

- A `procedures` table with a version column: rejected for now; it needs a migration and a lock so two concurrent reviews do not both write version n+1.
- LLM extraction of steps from free prose: deferred to the live provider; the rules give an exact eval today.

## Consequences

- Gain: no AI spend and no migration; concurrent reviews cannot corrupt versions, the next read recomputes them.
- Gain: deleting a review removes its version from the manual.
- Cost: a review's stored findings keep the version computed at creation; after a deletion the manual may renumber.
- Cost: steps must carry a marker; unmarked prose is not captured.
