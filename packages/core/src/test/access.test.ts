import { describe, expect, it } from "vitest";
import { accessibleModules, canAccess, FakeAuth, MODULES, type Session } from "../index";

const base = { tenantId: "t-a", userId: "u-a", locale: "es", plan: "free" } as const;
const owner: Session = { ...base, role: "owner", areas: [] };
const seller: Session = { ...base, role: "member", areas: ["sales"] };
const buyer: Session = { ...base, role: "member", areas: ["purchasing", "processes"] };

describe("canAccess (M7-R1)", () => {
  it("lists the six modules in a fixed order", () => {
    expect(MODULES).toEqual([
      "operations",
      "sales",
      "purchasing",
      "processes",
      "questions",
      "onboarding",
    ]);
  });

  it("an owner reaches every module, whatever its areas say", () => {
    for (const m of MODULES) expect(canAccess(owner, m), m).toBe(true);
    expect(accessibleModules(owner)).toEqual([...MODULES]);
  });

  it("a member reaches only its areas, in MODULES order", () => {
    for (const m of MODULES) expect(canAccess(seller, m), m).toBe(m === "sales");
    expect(accessibleModules(buyer)).toEqual(["purchasing", "processes"]);
  });

  it("denies by default: empty areas, unknown role or unknown module", () => {
    const empty: Session = { ...base, role: "member", areas: [] };
    expect(accessibleModules(empty)).toEqual([]);
    const odd = { ...base, role: "admin", areas: ["sales"] } as unknown as Session;
    expect(canAccess(odd, "sales")).toBe(false);
    expect(accessibleModules(odd)).toEqual([]);
    const sneaky = { ...base, role: "member", areas: ["billing"] } as unknown as Session;
    expect(canAccess(sneaky, "billing" as never)).toBe(false);
    expect(accessibleModules(sneaky)).toEqual([]);
  });
});

describe("FakeAuth roles (M7-R1)", () => {
  const auth = new FakeAuth(
    {
      "tok-owner": { userId: "u-a", tenantId: "t-a" },
      "tok-seller": { userId: "u-s", tenantId: "t-a", role: "member", areas: ["sales"] },
    },
    { "t-a": { id: "t-a", plan: "free", locale: "es" } },
  );

  it("a user without a role is an owner with no listed areas", async () => {
    expect(await auth.resolve("tok-owner")).toEqual(owner);
  });

  it("a member keeps its role and a copy of its areas", async () => {
    const s = await auth.resolve("tok-seller");
    expect(s).toEqual({ ...base, userId: "u-s", role: "member", areas: ["sales"] });
    (s!.areas as string[]).push("operations");
    expect((await auth.resolve("tok-seller"))?.areas).toEqual(["sales"]);
  });
});
