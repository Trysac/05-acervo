import type { ModuleName, Role } from "./access";
import type { Tenant } from "./auth";
import type { SqlDatabase } from "./sql";

/** One identity-provider user (issuer + subject) bound to one tenant, role and areas (ADR 0013). */
export interface Membership {
  tenantId: string;
  userId: string;
  issuer: string;
  subject: string;
  role: Role;
  areas: readonly ModuleName[];
  createdAt: string;
}

/**
 * Tenant-scoped except `findByIdentity`, which sign-in needs before any tenant is known. An active
 * identity or user id belongs to at most one tenant; removal is a soft delete (M7-R4).
 */
export interface MembershipRepository {
  /** "duplicate" when the identity or the user id is already active in any tenant. */
  create(m: Membership): Promise<"created" | "duplicate">;
  findByIdentity(issuer: string, subject: string): Promise<Membership | null>;
  /** Active members of the tenant, in insertion order. */
  list(tenantId: string): Promise<Membership[]>;
  /** False when the member is not active in this tenant. */
  setAreas(tenantId: string, userId: string, areas: readonly ModuleName[]): Promise<boolean>;
  /** Soft delete. False when the member is not active in this tenant. */
  remove(tenantId: string, userId: string, at: string): Promise<boolean>;
}

/** Tenant records (plan, locale) that sign-in reads; `put` upserts. */
export interface TenantDirectory {
  get(id: string): Promise<Tenant | null>;
  put(t: Tenant): Promise<void>;
}

const copy = (m: Membership): Membership => ({ ...m, areas: [...m.areas] });

interface StoredMember {
  m: Membership;
  deletedAt: string | null;
}

export class MemoryMembershipRepository implements MembershipRepository {
  private readonly rows: StoredMember[] = [];

  private active(): Membership[] {
    return this.rows.filter((r) => r.deletedAt === null).map((r) => r.m);
  }

  private find(tenantId: string, userId: string): StoredMember | undefined {
    return this.rows.find(
      (r) => r.deletedAt === null && r.m.tenantId === tenantId && r.m.userId === userId,
    );
  }

  async create(m: Membership): Promise<"created" | "duplicate"> {
    const clash = this.active().some(
      (x) => (x.issuer === m.issuer && x.subject === m.subject) || x.userId === m.userId,
    );
    if (clash) return "duplicate";
    this.rows.push({ m: copy(m), deletedAt: null });
    return "created";
  }

  async findByIdentity(issuer: string, subject: string): Promise<Membership | null> {
    const m = this.active().find((x) => x.issuer === issuer && x.subject === subject);
    return m ? copy(m) : null;
  }

  async list(tenantId: string): Promise<Membership[]> {
    return this.active()
      .filter((m) => m.tenantId === tenantId)
      .map(copy);
  }

  async setAreas(tenantId: string, userId: string, areas: readonly ModuleName[]): Promise<boolean> {
    const row = this.find(tenantId, userId);
    if (!row) return false;
    row.m = { ...row.m, areas: [...areas] };
    return true;
  }

  async remove(tenantId: string, userId: string, at: string): Promise<boolean> {
    const row = this.find(tenantId, userId);
    if (!row) return false;
    row.deletedAt = at;
    return true;
  }
}

interface MemberRow {
  tenant_id: string;
  user_id: string;
  issuer: string;
  subject: string;
  role: Role;
  areas: string;
  created_at: string;
}

const fromRow = (r: MemberRow): Membership => ({
  tenantId: r.tenant_id,
  userId: r.user_id,
  issuer: r.issuer,
  subject: r.subject,
  role: r.role,
  areas: JSON.parse(r.areas) as ModuleName[],
  createdAt: r.created_at,
});

const COLS = "tenant_id, user_id, issuer, subject, role, areas, created_at";

export class SqlMembershipRepository implements MembershipRepository {
  constructor(private readonly db: SqlDatabase) {}

  // The partial unique indexes of migration 0003 decide duplicates, so two concurrent creates
  // cannot both win.
  async create(m: Membership): Promise<"created" | "duplicate"> {
    try {
      await this.db
        .prepare(`INSERT INTO memberships (${COLS}, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`)
        .bind(
          m.tenantId,
          m.userId,
          m.issuer,
          m.subject,
          m.role,
          JSON.stringify(m.areas),
          m.createdAt,
        )
        .run();
      return "created";
    } catch (e) {
      if (e instanceof Error && /UNIQUE/i.test(e.message)) return "duplicate";
      throw e;
    }
  }

  async findByIdentity(issuer: string, subject: string): Promise<Membership | null> {
    const row = await this.db
      .prepare(
        `SELECT ${COLS} FROM memberships WHERE issuer = ? AND subject = ? AND deleted_at IS NULL`,
      )
      .bind(issuer, subject)
      .first<MemberRow>();
    return row ? fromRow(row) : null;
  }

  async list(tenantId: string): Promise<Membership[]> {
    const { results } = await this.db
      .prepare(
        `SELECT ${COLS} FROM memberships WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY rowid`,
      )
      .bind(tenantId)
      .all<MemberRow>();
    return results.map(fromRow);
  }

  async setAreas(tenantId: string, userId: string, areas: readonly ModuleName[]): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        "UPDATE memberships SET areas = ? WHERE tenant_id = ? AND user_id = ? AND deleted_at IS NULL",
      )
      .bind(JSON.stringify(areas), tenantId, userId)
      .run();
    return meta.changes > 0;
  }

  async remove(tenantId: string, userId: string, at: string): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        "UPDATE memberships SET deleted_at = ? WHERE tenant_id = ? AND user_id = ? AND deleted_at IS NULL",
      )
      .bind(at, tenantId, userId)
      .run();
    return meta.changes > 0;
  }
}

export class MemoryTenantDirectory implements TenantDirectory {
  private readonly rows = new Map<string, Tenant>();

  constructor(initial: Record<string, Tenant> = {}) {
    for (const t of Object.values(initial)) this.rows.set(t.id, { ...t });
  }

  async get(id: string): Promise<Tenant | null> {
    const t = this.rows.get(id);
    return t ? { ...t } : null;
  }

  async put(t: Tenant): Promise<void> {
    this.rows.set(t.id, { ...t });
  }
}

export class SqlTenantDirectory implements TenantDirectory {
  constructor(private readonly db: SqlDatabase) {}

  async get(id: string): Promise<Tenant | null> {
    return this.db
      .prepare("SELECT id, plan, locale FROM tenants WHERE id = ?")
      .bind(id)
      .first<Tenant>();
  }

  async put(t: Tenant): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO tenants (id, plan, locale) VALUES (?, ?, ?) " +
          "ON CONFLICT (id) DO UPDATE SET plan = excluded.plan, locale = excluded.locale",
      )
      .bind(t.id, t.plan, t.locale)
      .run();
  }
}
