import {
  MemoryMembershipRepository,
  MemoryMeter,
  MemoryReminderRepository,
  MemoryReviewRepository,
  MemoryTenantDirectory,
  migrate,
  SqlMembershipRepository,
  SqlMeter,
  SqlReminderRepository,
  SqlReviewRepository,
  SqlTenantDirectory,
} from "../index";
import type {
  MembershipRepository,
  MeterPort,
  ReminderRepository,
  ReviewRepository,
  TenantDirectory,
} from "../index";
import { MIGRATIONS_DIR, nodeSqlite, readMigrations } from "../node";

export interface Adapters {
  reviews: ReviewRepository;
  meter: MeterPort;
  reminders: ReminderRepository;
  members: MembershipRepository;
  tenants: TenantDirectory;
}

/** Both adapter families, so every contract test runs against memory and SQL. */
export const ADAPTERS: [string, () => Promise<Adapters>][] = [
  [
    "memory",
    async () => ({
      reviews: new MemoryReviewRepository(),
      meter: new MemoryMeter(),
      reminders: new MemoryReminderRepository(),
      members: new MemoryMembershipRepository(),
      tenants: new MemoryTenantDirectory(),
    }),
  ],
  [
    "sql",
    async () => {
      const db = nodeSqlite();
      await migrate(db, readMigrations(MIGRATIONS_DIR));
      return {
        reviews: new SqlReviewRepository(db),
        meter: new SqlMeter(db),
        reminders: new SqlReminderRepository(db),
        members: new SqlMembershipRepository(db),
        tenants: new SqlTenantDirectory(db),
      };
    },
  ],
];
