import { describe, expect, it } from "vitest";
import type { Membership } from "../index";
import { ADAPTERS } from "./adapters";

const ISS = "https://idp.example.test";

const member = (tenantId: string, userId: string, subject: string): Membership => ({
  tenantId,
  userId,
  issuer: ISS,
  subject,
  role: "member",
  areas: ["sales"],
  createdAt: "2026-11-30T10:00:00.000Z",
});

describe.each(ADAPTERS)("MembershipRepository on %s (M7-R4)", (_name, make) => {
  it("creates members and lists only the given tenant's, in insertion order", async () => {
    const { members } = await make();
    expect(await members.create(member("t-a", "u-1", "s-1"))).toBe("created");
    expect(await members.create(member("t-a", "u-2", "s-2"))).toBe("created");
    expect(await members.create(member("t-b", "u-3", "s-3"))).toBe("created");
    expect((await members.list("t-a")).map((m) => m.userId)).toEqual(["u-1", "u-2"]);
    expect(await members.list("t-b")).toEqual([member("t-b", "u-3", "s-3")]);
  });

  it("finds an active member by issuer and subject, and nothing else", async () => {
    const { members } = await make();
    await members.create(member("t-a", "u-1", "s-1"));
    expect(await members.findByIdentity(ISS, "s-1")).toEqual(member("t-a", "u-1", "s-1"));
    expect(await members.findByIdentity(ISS, "s-x")).toBeNull();
    expect(await members.findByIdentity("https://other.example.test", "s-1")).toBeNull();
  });

  it("an active identity or user id cannot be added twice, in any tenant", async () => {
    const { members } = await make();
    await members.create(member("t-a", "u-1", "s-1"));
    expect(await members.create(member("t-b", "u-9", "s-1"))).toBe("duplicate");
    expect(await members.create(member("t-a", "u-1", "s-2"))).toBe("duplicate");
    expect((await members.list("t-b")).length).toBe(0);
    expect((await members.list("t-a")).length).toBe(1);
  });

  it("sets areas and removes only within the scope tenant", async () => {
    const { members } = await make();
    await members.create(member("t-a", "u-1", "s-1"));
    expect(await members.setAreas("t-b", "u-1", ["operations"])).toBe(false);
    expect(await members.remove("t-b", "u-1", "2026-11-30T11:00:00.000Z")).toBe(false);
    expect((await members.findByIdentity(ISS, "s-1"))?.areas).toEqual(["sales"]);

    expect(await members.setAreas("t-a", "u-1", ["operations", "sales"])).toBe(true);
    expect((await members.list("t-a"))[0]?.areas).toEqual(["operations", "sales"]);
  });

  it("removal is a soft delete: the member disappears and its identity can join again", async () => {
    const { members } = await make();
    await members.create(member("t-a", "u-1", "s-1"));
    expect(await members.remove("t-a", "u-1", "2026-11-30T11:00:00.000Z")).toBe(true);
    expect(await members.remove("t-a", "u-1", "2026-11-30T11:00:00.000Z")).toBe(false);
    expect(await members.setAreas("t-a", "u-1", ["sales"])).toBe(false);
    expect(await members.findByIdentity(ISS, "s-1")).toBeNull();
    expect(await members.list("t-a")).toEqual([]);
    expect(await members.create(member("t-b", "u-2", "s-1"))).toBe("created");
    expect((await members.findByIdentity(ISS, "s-1"))?.tenantId).toBe("t-b");
  });

  it("returns copies, so callers cannot change stored rows", async () => {
    const { members } = await make();
    await members.create(member("t-a", "u-1", "s-1"));
    const found = await members.findByIdentity(ISS, "s-1");
    (found!.areas as string[]).push("operations");
    expect((await members.list("t-a"))[0]?.areas).toEqual(["sales"]);
  });
});

describe.each(ADAPTERS)("TenantDirectory on %s (M7-R3)", (_name, make) => {
  it("stores tenants and answers null for an unknown id", async () => {
    const { tenants } = await make();
    await tenants.put({ id: "t-a", plan: "pro", locale: "en" });
    expect(await tenants.get("t-a")).toEqual({ id: "t-a", plan: "pro", locale: "en" });
    expect(await tenants.get("t-b")).toBeNull();
    await tenants.put({ id: "t-a", plan: "free", locale: "es" });
    expect(await tenants.get("t-a")).toEqual({ id: "t-a", plan: "free", locale: "es" });
  });
});
