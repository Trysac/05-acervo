import { describe, expect, it } from "vitest";
import { isApprovingTooFast } from "@/lib/approval-pace";

describe("isApprovingTooFast", () => {
  it("warns when 3 approvals land within 10 seconds", () => {
    expect(isApprovingTooFast([0, 4000, 9000])).toBe(true);
  });
  it("does not warn when 3 approvals span more than 10 seconds", () => {
    expect(isApprovingTooFast([0, 6000, 11000])).toBe(false);
  });
  it("does not warn with only 2 approvals", () => {
    expect(isApprovingTooFast([0, 1000])).toBe(false);
  });
});
