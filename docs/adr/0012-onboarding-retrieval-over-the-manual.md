# ADR-0012: Module 6 answers new employees from the manual and the chat they send

- Status: accepted
- Date: 2026-11-30

## Context

- Module 6 (Incorporación de personal): the new employee asks and Acervo answers with the manual and real cases (doc 32 §2).
- Module 4 already derives a per-tenant manual from stored reviews (ADR 0010). Acervo stores findings, never raw chats.
- No live model provider is configured (Gemini key is needs-miguel).

## Decision

- Lexical retrieval with fixed rules: folded terms of 4+ characters, a Spanish stop list, 5-character stems; title hits weigh double. No `LlmPort`, no meter; `costUsd: 0`, `source: "live"`.
- The manual is module 4's `getManual` for the session tenant; module 6 only reads it.
- Real cases come from the `chatText` sent with the question, cited by line; nothing new is stored but the review.
- Reviews live in the `reviews` table with `module: "onboarding"` and share the daily plan limit. No new table or migration.

## Alternatives

- Embeddings or an LLM ranker: deferred to the live provider; the rules give an exact eval today and run offline.
- Keeping chats to mine cases later: rejected; it stores raw employee messages and widens the data held per tenant.

## Consequences

- Gain: answers are exact, cited and free; the eval is deterministic.
- Cost: synonyms and paraphrases with no shared stem miss (`no_match`), never a wrong guess.
- Cost: cases need the employee, or the app on their behalf, to send the team chat.
