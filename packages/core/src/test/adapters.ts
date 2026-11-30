import {
  MemoryMeter,
  MemoryReviewRepository,
  migrate,
  SqlMeter,
  SqlReviewRepository,
} from "../index";
import type { MeterPort, ReviewRepository } from "../index";
import { MIGRATIONS_DIR, nodeSqlite, readMigrations } from "../node";

export interface Adapters {
  reviews: ReviewRepository;
  meter: MeterPort;
}

/** Both adapter families, so every contract test runs against memory and SQL. */
export const ADAPTERS: [string, () => Promise<Adapters>][] = [
  ["memory", async () => ({ reviews: new MemoryReviewRepository(), meter: new MemoryMeter() })],
  [
    "sql",
    async () => {
      const db = nodeSqlite();
      await migrate(db, readMigrations(MIGRATIONS_DIR));
      return { reviews: new SqlReviewRepository(db), meter: new SqlMeter(db) };
    },
  ],
];
