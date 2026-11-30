import { describe, expect, it } from "vitest";
import { bearerToken, FakeAuth, startOfUtcDay } from "../index";

const auth = new FakeAuth(
  {
    "tok-a": { userId: "u-a", tenantId: "t-a" },
    "tok-b": { userId: "u-b", tenantId: "t-b" },
    "tok-orphan": { userId: "u-x", tenantId: "t-gone" },
  },
  {
    "t-a": { id: "t-a", plan: "free", locale: "es" },
    "t-b": { id: "t-b", plan: "pro", locale: "en" },
  },
);

describe("FakeAuth (R2, R3)", () => {
  it("resolves a known token to a session whose plan and locale come from the tenant record", async () => {
    expect(await auth.resolve("tok-a")).toEqual({
      tenantId: "t-a",
      userId: "u-a",
      locale: "es",
      plan: "free",
      role: "owner",
      areas: [],
    });
    expect((await auth.resolve("tok-b"))?.plan).toBe("pro");
  });

  it("returns null for an unknown token or a user whose tenant does not exist", async () => {
    expect(await auth.resolve("nope")).toBeNull();
    expect(await auth.resolve("")).toBeNull();
    expect(await auth.resolve("tok-orphan")).toBeNull();
  });
});

describe("bearerToken", () => {
  it.each([
    ["Bearer abc", "abc"],
    ["bearer   abc  ", "abc"],
    ["Basic abc", null],
    ["Bearer ", null],
    ["", null],
    [null, null],
    [undefined, null],
  ] as const)("%s → %s", (header, want) => {
    expect(bearerToken(header)).toBe(want);
  });
});

describe("startOfUtcDay", () => {
  it("truncates to 00:00 UTC", () => {
    expect(startOfUtcDay(new Date("2026-11-29T23:59:59.999Z"))).toBe("2026-11-29T00:00:00.000Z");
  });
});
