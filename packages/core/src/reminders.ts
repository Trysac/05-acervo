import type { Locale } from "./i18n";
import type { SqlDatabase, SqlValue } from "./sql";

export type ReminderStatus = "draft" | "approved";
export const REMINDER_STATUSES: readonly ReminderStatus[] = ["draft", "approved"];

/** A collections message drafted for one debtor. Approving records consent; it never sends. */
export interface Reminder {
  id: string;
  tenantId: string;
  reviewId: string;
  createdAt: string;
  client: string;
  balance: number;
  daysOverdue: number;
  rows: number[];
  kind: "overdue" | "broken_promise";
  locale: Locale;
  text: string;
  status: ReminderStatus;
  approvedBy?: string;
  approvedAt?: string;
}

export type ApproveResult = "approved" | "not_draft" | "not_found";

/** Tenant-scoped like `ReviewRepository`: other tenants' rows behave as absent. */
export interface ReminderRepository {
  /** All or nothing; every reminder must belong to `tenantId`. */
  saveMany(tenantId: string, reminders: Reminder[]): Promise<void>;
  get(tenantId: string, id: string): Promise<Reminder | null>;
  /** Insertion order, soft-deleted excluded. */
  list(tenantId: string, filter?: { status?: ReminderStatus }): Promise<Reminder[]>;
  approve(tenantId: string, id: string, userId: string, at: string): Promise<ApproveResult>;
  /** Hides every reminder of `reviewId` for this tenant (M2-R8). */
  softDeleteByReview(tenantId: string, reviewId: string, at: string): Promise<void>;
}

function assertScope(tenantId: string, reminders: Reminder[]): void {
  if (reminders.some((r) => r.tenantId !== tenantId))
    throw new Error("reminder tenant does not match the scope");
}

const clone = <T>(v: T): T => structuredClone(v);

interface StoredReminder {
  reminder: Reminder;
  deletedAt: string | null;
}

export class MemoryReminderRepository implements ReminderRepository {
  /** Keyed by id across tenants, like the SQL primary key; Map keeps insertion order. */
  private readonly rows = new Map<string, StoredReminder>();

  private live(tenantId: string, id: string): StoredReminder | null {
    const row = this.rows.get(id);
    return row && row.reminder.tenantId === tenantId && row.deletedAt === null ? row : null;
  }

  async saveMany(tenantId: string, reminders: Reminder[]): Promise<void> {
    assertScope(tenantId, reminders);
    if (reminders.some((r) => this.rows.has(r.id))) throw new Error("reminder id already exists");
    for (const r of reminders) this.rows.set(r.id, { reminder: clone(r), deletedAt: null });
  }

  async get(tenantId: string, id: string): Promise<Reminder | null> {
    const row = this.live(tenantId, id);
    return row ? clone(row.reminder) : null;
  }

  async list(tenantId: string, filter: { status?: ReminderStatus } = {}): Promise<Reminder[]> {
    return [...this.rows.values()]
      .filter(
        (r) =>
          r.reminder.tenantId === tenantId &&
          r.deletedAt === null &&
          (filter.status === undefined || r.reminder.status === filter.status),
      )
      .map((r) => clone(r.reminder));
  }

  async approve(tenantId: string, id: string, userId: string, at: string): Promise<ApproveResult> {
    const row = this.live(tenantId, id);
    if (!row) return "not_found";
    if (row.reminder.status !== "draft") return "not_draft";
    row.reminder = { ...row.reminder, status: "approved", approvedBy: userId, approvedAt: at };
    return "approved";
  }

  async softDeleteByReview(tenantId: string, reviewId: string, at: string): Promise<void> {
    for (const r of this.rows.values())
      if (
        r.reminder.tenantId === tenantId &&
        r.reminder.reviewId === reviewId &&
        r.deletedAt === null
      )
        r.deletedAt = at;
  }
}

export class SqlReminderRepository implements ReminderRepository {
  constructor(private readonly db: SqlDatabase) {}

  // One multi-row INSERT, so a failure stores none of the drafts.
  async saveMany(tenantId: string, reminders: Reminder[]): Promise<void> {
    assertScope(tenantId, reminders);
    if (reminders.length === 0) return;
    const values: SqlValue[] = reminders.flatMap((r) => [
      r.id,
      tenantId,
      r.reviewId,
      r.status,
      r.createdAt,
      JSON.stringify(r),
    ]);
    await this.db
      .prepare(
        "INSERT INTO reminders (id, tenant_id, review_id, status, created_at, deleted_at, body) VALUES " +
          reminders.map(() => "(?, ?, ?, ?, ?, NULL, ?)").join(", "),
      )
      .bind(...values)
      .run();
  }

  async get(tenantId: string, id: string): Promise<Reminder | null> {
    const row = await this.db
      .prepare("SELECT body FROM reminders WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL")
      .bind(tenantId, id)
      .first<{ body: string }>();
    return row ? (JSON.parse(row.body) as Reminder) : null;
  }

  async list(tenantId: string, filter: { status?: ReminderStatus } = {}): Promise<Reminder[]> {
    const params: SqlValue[] = [tenantId];
    let sql = "SELECT body FROM reminders WHERE tenant_id = ? AND deleted_at IS NULL";
    if (filter.status !== undefined) {
      sql += " AND status = ?";
      params.push(filter.status);
    }
    const { results } = await this.db
      .prepare(sql + " ORDER BY rowid")
      .bind(...params)
      .all<{ body: string }>();
    return results.map((r) => JSON.parse(r.body) as Reminder);
  }

  // Conditional UPDATE: two concurrent approvals cannot both succeed.
  async approve(tenantId: string, id: string, userId: string, at: string): Promise<ApproveResult> {
    const { meta } = await this.db
      .prepare(
        "UPDATE reminders SET status = 'approved', " +
          "body = json_set(body, '$.status', 'approved', '$.approvedBy', ?, '$.approvedAt', ?) " +
          "WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL AND status = 'draft'",
      )
      .bind(userId, at, tenantId, id)
      .run();
    if (meta.changes > 0) return "approved";
    return (await this.get(tenantId, id)) ? "not_draft" : "not_found";
  }

  async softDeleteByReview(tenantId: string, reviewId: string, at: string): Promise<void> {
    await this.db
      .prepare(
        "UPDATE reminders SET deleted_at = ? WHERE tenant_id = ? AND review_id = ? AND deleted_at IS NULL",
      )
      .bind(at, tenantId, reviewId)
      .run();
  }
}

export type PublicReminder = Omit<Reminder, "tenantId">;

/** API view: the tenant id never leaves the server. */
export function publicReminder(r: Reminder): PublicReminder {
  const { tenantId: _tenantId, ...rest } = r;
  return clone(rest);
}
