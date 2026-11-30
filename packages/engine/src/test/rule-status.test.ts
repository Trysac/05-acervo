import { describe, expect, it } from "vitest";
import { ageInDays, needsReconfirmation } from "@/lib/rule-status";

describe("needsReconfirmation", () => {
  it("flags a rule older than 60 days (14/09 is 75 days old)", () => {
    expect(ageInDays("2026-09-14")).toBe(75);
    expect(needsReconfirmation({ saidOn: "2026-09-14" })).toBe(true);
  });
  it("flags a recent rule contradicted by a newer chat", () => {
    expect(needsReconfirmation({ saidOn: "2026-10-15", contradictedBy: { quote: "x" } })).toBe(true);
  });
  it("does not flag a recent uncontradicted rule", () => {
    expect(needsReconfirmation({ saidOn: "2026-11-02" })).toBe(false);
  });
});
