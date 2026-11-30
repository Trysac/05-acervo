import type { SqlDatabase } from "./sql";

/** One module run for one tenant. `findings` is the module's own JSON shape. */
export interface Review<F = unknown> {
  id: string;
  tenantId: string;
  module: string;
  createdAt: string;
  source: "live" | "sample";
  fallbackReason?: string;
  costUsd: number;
  counts: Record<string, number>;
  findings: F;
}

export type ReviewSummary = Omit<Review, "tenantId" | "findings">;

/** Tenant-scoped: every method takes the tenant id first and never sees other tenants' rows. */
export interface ReviewRepository {
  save(tenantId: string, review: Review): Promise<void>;
  get(tenantId: string, id: string): Promise<Review | null>;
  /** Newest first, soft-deleted excluded. */
  list(tenantId: string): Promise<Review[]>;
  /** False when the review does not exist for this tenant or is already deleted. */
  softDelete(tenantId: string, id: string, at: string): Promise<boolean>;
  /** Reviews created at or after `isoTs`, soft-deleted included (deleting does not refund quota). */
  countSince(tenantId: string, isoTs: string): Promise<number>;
  /**
   * Saves only while `countSince(tenantId, sinceIso) < limit`, as one atomic step, so concurrent
   * requests cannot overshoot a plan limit. False when the limit is reached and nothing was saved.
   */
  saveWithinLimit(
    tenantId: string,
    review: Review,
    sinceIso: string,
    limit: number,
  ): Promise<boolean>;
}

function assertScope(tenantId: string, review: Review): void {
  if (review.tenantId !== tenantId) throw new Error("review tenant does not match the scope");
}

const clone = <T>(v: T): T => structuredClone(v);

/** Newest first; a createdAt tie falls back to save order (C-2), never to the id string. */
const newestFirst = (a: StoredReview, b: StoredReview): number =>
  a.review.createdAt < b.review.createdAt
    ? 1
    : a.review.createdAt > b.review.createdAt
      ? -1
      : b.seq - a.seq;

interface StoredReview {
  review: Review;
  deletedAt: string | null;
  /** Save order, like SQLite's rowid. */
  seq: number;
}

export class MemoryReviewRepository implements ReviewRepository {
  /** Keyed by id across tenants, like the SQL primary key, so ids never collide. */
  private readonly rows = new Map<string, StoredReview>();

  private live(tenantId: string, id: string): StoredReview | null {
    const row = this.rows.get(id);
    return row && row.review.tenantId === tenantId && row.deletedAt === null ? row : null;
  }

  async save(tenantId: string, review: Review): Promise<void> {
    assertScope(tenantId, review);
    if (this.rows.has(review.id)) throw new Error("review id already exists");
    this.rows.set(review.id, { review: clone(review), deletedAt: null, seq: this.rows.size });
  }

  async get(tenantId: string, id: string): Promise<Review | null> {
    const row = this.live(tenantId, id);
    return row ? clone(row.review) : null;
  }

  async list(tenantId: string): Promise<Review[]> {
    return [...this.rows.values()]
      .filter((r) => r.review.tenantId === tenantId && r.deletedAt === null)
      .sort(newestFirst)
      .map((r) => clone(r.review));
  }

  async softDelete(tenantId: string, id: string, at: string): Promise<boolean> {
    const row = this.live(tenantId, id);
    if (!row) return false;
    row.deletedAt = at;
    return true;
  }

  async countSince(tenantId: string, isoTs: string): Promise<number> {
    let n = 0;
    for (const r of this.rows.values())
      if (r.review.tenantId === tenantId && r.review.createdAt >= isoTs) n++;
    return n;
  }

  // No await between the count and the insert: on one event loop this is atomic.
  async saveWithinLimit(
    tenantId: string,
    review: Review,
    sinceIso: string,
    limit: number,
  ): Promise<boolean> {
    assertScope(tenantId, review);
    let n = 0;
    for (const r of this.rows.values())
      if (r.review.tenantId === tenantId && r.review.createdAt >= sinceIso) n++;
    if (n >= limit) return false;
    if (this.rows.has(review.id)) throw new Error("review id already exists");
    this.rows.set(review.id, { review: clone(review), deletedAt: null, seq: this.rows.size });
    return true;
  }
}

export class SqlReviewRepository implements ReviewRepository {
  constructor(private readonly db: SqlDatabase) {}

  async save(tenantId: string, review: Review): Promise<void> {
    assertScope(tenantId, review);
    await this.db
      .prepare(
        "INSERT INTO reviews (id, tenant_id, module, created_at, deleted_at, body) VALUES (?, ?, ?, ?, NULL, ?)",
      )
      .bind(review.id, tenantId, review.module, review.createdAt, JSON.stringify(review))
      .run();
  }

  async get(tenantId: string, id: string): Promise<Review | null> {
    const row = await this.db
      .prepare("SELECT body FROM reviews WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL")
      .bind(tenantId, id)
      .first<{ body: string }>();
    return row ? (JSON.parse(row.body) as Review) : null;
  }

  async list(tenantId: string): Promise<Review[]> {
    const { results } = await this.db
      .prepare(
        "SELECT body FROM reviews WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, rowid DESC",
      )
      .bind(tenantId)
      .all<{ body: string }>();
    return results.map((r) => JSON.parse(r.body) as Review);
  }

  async softDelete(tenantId: string, id: string, at: string): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        "UPDATE reviews SET deleted_at = ? WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL",
      )
      .bind(at, tenantId, id)
      .run();
    return meta.changes > 0;
  }

  async countSince(tenantId: string, isoTs: string): Promise<number> {
    const row = await this.db
      .prepare("SELECT COUNT(*) AS n FROM reviews WHERE tenant_id = ? AND created_at >= ?")
      .bind(tenantId, isoTs)
      .first<{ n: number }>();
    return Number(row?.n ?? 0);
  }

  // One conditional INSERT: SQLite/D1 runs a statement atomically, so the count cannot go stale.
  async saveWithinLimit(
    tenantId: string,
    review: Review,
    sinceIso: string,
    limit: number,
  ): Promise<boolean> {
    assertScope(tenantId, review);
    const { meta } = await this.db
      .prepare(
        "INSERT INTO reviews (id, tenant_id, module, created_at, deleted_at, body) " +
          "SELECT ?, ?, ?, ?, NULL, ? " +
          "WHERE (SELECT COUNT(*) FROM reviews WHERE tenant_id = ? AND created_at >= ?) < ?",
      )
      .bind(
        review.id,
        tenantId,
        review.module,
        review.createdAt,
        JSON.stringify(review),
        tenantId,
        sinceIso,
        limit,
      )
      .run();
    return meta.changes > 0;
  }
}

export function toSummary(r: Review): ReviewSummary {
  const { tenantId: _tenantId, findings: _findings, ...summary } = r;
  return clone(summary);
}
