# ADR-0009: Module 3 is rule-based and stores suggestions inside the review

- Status: accepted
- Date: 2026-11-30

## Context

- Module 3 (Compras e inventario) suggests replenishment from sales and supplier lead times (doc 32 §2).
- Demand and reorder points are arithmetic; supplier delays in the chat have clear lexical signals ("llega en 5 días", "el jueves").
- Unlike module 2's reminders, a suggestion has no lifecycle yet: nobody approves or sends a purchase order.

## Decision

- Deterministic rules, no `LlmPort`, no meter; `costUsd: 0`, `source: "live"` (as ADR 0008).
- Trailing 28-day average demand, 3 safety days, 14 days of cover, rounded up to the supplier lot. Constants live in the module, not in the request.
- The latest supplier quote in the chat overrides the sheet's `plazo_dias`, and the suggestion cites which one it used.
- Suggestions live in the review body (`reviews` table, `module: "purchasing"`). No new table or migration; tenancy, quota and soft delete are module 1's.

## Alternatives

- Purchase-order drafts with approval (like reminders): deferred until a supplier channel exists (same needs-miguel as messaging).
- Exponential smoothing or seasonality: rejected for now; 28 days of synthetic data cannot validate it.
- Tunable safety and cover days per tenant: deferred to pack rules when a second niche needs other values.

## Consequences

- Gain: No AI spend, no migration; the eval is exact.
- Gain: Every suggested number can be recomputed from cited rows.
- Cost: Fixed constants fit a distributor; other niches will need pack-level overrides.
