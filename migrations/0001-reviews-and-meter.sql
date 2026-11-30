-- Module 1: tenant-scoped reviews and GenAI call meter. Forward-only; never edit once applied.
CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  module TEXT NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  body TEXT NOT NULL
);
CREATE INDEX reviews_tenant_created ON reviews (tenant_id, created_at);

CREATE TABLE genai_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL,
  ts TEXT NOT NULL,
  provider TEXT NOT NULL,
  operation TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cost_usd REAL NOT NULL,
  latency_ms INTEGER NOT NULL
);
CREATE INDEX genai_calls_tenant_ts ON genai_calls (tenant_id, ts);
