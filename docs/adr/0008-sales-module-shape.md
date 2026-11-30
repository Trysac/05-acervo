# ADR-0008: Module 2 is rule-based, shares the review store and quota, and keeps reminders apart

- Status: accepted
- Date: 2026-11-29

## Context

- Module 2 (Ventas y cobranza) reads a receivables sheet and a collections chat, and drafts payment reminders that a person approves (doc 32 §2).
- Debts and promises have clear lexical and arithmetic signals; an LLM adds cost and nondeterminism without a measured gain yet.
- Reminders change state after the review (draft → approved); reviews are immutable documents.

## Decision

- Detection and drafting are deterministic. No `LlmPort`, no meter call; the review carries `costUsd: 0` and `source: "live"` (computed from the input, not replayed).
- Sales reviews live in the existing `reviews` table with `module: "sales"`. The API filters by module, so an id from one module answers 404 under the other.
- The daily `reviewsPerDay` limit is one quota per tenant across modules, through the same atomic `saveWithinLimit`.
- Reminders get their own tenant-scoped repository and table (`migrations/0002-reminders.sql`), with soft delete tied to the review.
- Reminder text comes only from the EN/ES catalogs. Approval marks a reminder ready; sending needs a provider (needs-miguel).
- The review is saved first, then its reminders. A failure between the two leaves a review without reminders, never reminders without a review.

## Alternatives

- LLM promise extraction: deferred; revisit when the labelled eval shows recall below 0.9 on real-shaped chats.
- A quota per module: rejected for now; one plan number is simpler to mirror in the UI.
- Reminders inside the review body: rejected; approval would rewrite an immutable document.

## Consequences

- Gain: No AI spend for module 2; the eval is exact and fast.
- Gain: Shared tenancy, quota and soft-delete code paths.
- Cost: Spanish-centric verb and date rules; English chats need their own lexicon later.
