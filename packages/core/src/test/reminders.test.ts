import { describe, expect, it } from "vitest";
import type { Reminder } from "../index";
import { ADAPTERS } from "./adapters";

const reminder = (tenantId: string, id: string, reviewId = "rv1"): Reminder => ({
  id,
  tenantId,
  reviewId,
  createdAt: "2026-11-29T10:00:00.000Z",
  client: "Bodega Sur",
  balance: 120.5,
  daysOverdue: 12,
  rows: [2, 4],
  kind: "overdue",
  locale: "es",
  text: "Hola Bodega Sur, ...",
  status: "draft",
});

describe.each(ADAPTERS)("ReminderRepository on %s (M2-R6–R8)", (_name, make) => {
  it("saves drafts and reads them back for their tenant", async () => {
    const { reminders } = await make();
    const a = reminder("t-a", "m1");
    await reminders.saveMany("t-a", [a, reminder("t-a", "m2")]);
    expect(await reminders.get("t-a", "m1")).toEqual(a);
    expect((await reminders.list("t-a")).map((r) => r.id)).toEqual(["m1", "m2"]);
  });

  it("refuses a reminder whose tenant differs from the scope", async () => {
    const { reminders } = await make();
    await expect(reminders.saveMany("t-a", [reminder("t-b", "m1")])).rejects.toThrow();
    expect(await reminders.get("t-b", "m1")).toBeNull();
  });

  it("approves a draft once, recording who and when", async () => {
    const { reminders } = await make();
    await reminders.saveMany("t-a", [reminder("t-a", "m1")]);
    expect(await reminders.approve("t-a", "m1", "u-01", "2026-11-29T11:00:00.000Z")).toBe(
      "approved",
    );
    expect(await reminders.get("t-a", "m1")).toMatchObject({
      status: "approved",
      approvedBy: "u-01",
      approvedAt: "2026-11-29T11:00:00.000Z",
    });
    expect(await reminders.approve("t-a", "m1", "u-01", "2026-11-29T12:00:00.000Z")).toBe(
      "not_draft",
    );
    expect(await reminders.approve("t-a", "nope", "u-01", "2026-11-29T12:00:00.000Z")).toBe(
      "not_found",
    );
  });

  it("filters the list by status", async () => {
    const { reminders } = await make();
    await reminders.saveMany("t-a", [reminder("t-a", "m1"), reminder("t-a", "m2")]);
    await reminders.approve("t-a", "m2", "u-01", "2026-11-29T11:00:00.000Z");
    expect((await reminders.list("t-a", { status: "draft" })).map((r) => r.id)).toEqual(["m1"]);
    expect((await reminders.list("t-a", { status: "approved" })).map((r) => r.id)).toEqual(["m2"]);
  });

  it("tenant B cannot read, list or approve tenant A's reminder (M2-R7)", async () => {
    const { reminders } = await make();
    await reminders.saveMany("t-a", [reminder("t-a", "m1")]);
    expect(await reminders.get("t-b", "m1")).toBeNull();
    expect(await reminders.list("t-b")).toEqual([]);
    expect(await reminders.approve("t-b", "m1", "u-02", "2026-11-29T11:00:00.000Z")).toBe(
      "not_found",
    );
    expect((await reminders.get("t-a", "m1"))?.status).toBe("draft");
  });

  it("hides reminders of a deleted review, only for that tenant (M2-R8)", async () => {
    const { reminders } = await make();
    await reminders.saveMany("t-a", [reminder("t-a", "m1", "rv1"), reminder("t-a", "m2", "rv2")]);
    await reminders.saveMany("t-b", [reminder("t-b", "m3", "rv1")]);
    await reminders.softDeleteByReview("t-a", "rv1", "2026-11-29T12:00:00.000Z");
    expect(await reminders.get("t-a", "m1")).toBeNull();
    expect((await reminders.list("t-a")).map((r) => r.id)).toEqual(["m2"]);
    expect(await reminders.approve("t-a", "m1", "u-01", "2026-11-29T12:00:00.000Z")).toBe(
      "not_found",
    );
    expect((await reminders.list("t-b")).map((r) => r.id)).toEqual(["m3"]);
  });
});
