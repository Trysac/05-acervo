-- Module 7: tenant records and identity-provider memberships with areas (ADR 0013).
-- Forward-only; never edit once applied. Removal is a soft delete (deleted_at).
CREATE TABLE tenants (
  id TEXT PRIMARY KEY,
  plan TEXT NOT NULL,
  locale TEXT NOT NULL
);
CREATE TABLE memberships (
  tenant_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  role TEXT NOT NULL,
  areas TEXT NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE UNIQUE INDEX memberships_active_identity ON memberships (issuer, subject)
  WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX memberships_active_user ON memberships (user_id) WHERE deleted_at IS NULL;
CREATE INDEX memberships_tenant ON memberships (tenant_id);
