-- Module 2: reminder drafts per tenant, tied to the sales review that produced them (ADR 0008).
-- Forward-only; never edit once applied.
CREATE TABLE reminders (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  review_id TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  body TEXT NOT NULL
);
CREATE INDEX reminders_tenant_review ON reminders (tenant_id, review_id);
