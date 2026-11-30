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
}

export class MemoryReviewRepository implements ReviewRepository {
  async save(_t: string, _r: Review): Promise<void> {
    throw new Error("not implemented");
  }
  async get(_t: string, _id: string): Promise<Review | null> {
    throw new Error("not implemented");
  }
  async list(_t: string): Promise<Review[]> {
    throw new Error("not implemented");
  }
  async softDelete(_t: string, _id: string, _at: string): Promise<boolean> {
    throw new Error("not implemented");
  }
  async countSince(_t: string, _isoTs: string): Promise<number> {
    throw new Error("not implemented");
  }
}

export class SqlReviewRepository implements ReviewRepository {
  constructor(private readonly db: SqlDatabase) {}
  async save(_t: string, _r: Review): Promise<void> {
    void this.db;
    throw new Error("not implemented");
  }
  async get(_t: string, _id: string): Promise<Review | null> {
    throw new Error("not implemented");
  }
  async list(_t: string): Promise<Review[]> {
    throw new Error("not implemented");
  }
  async softDelete(_t: string, _id: string, _at: string): Promise<boolean> {
    throw new Error("not implemented");
  }
  async countSince(_t: string, _isoTs: string): Promise<number> {
    throw new Error("not implemented");
  }
}

export function toSummary(_r: Review): ReviewSummary {
  throw new Error("not implemented");
}
