import { describe, expect, it } from "vitest";
import { formatDay } from "@/lib/dates";

describe("formatDay (ADR-003 D7)", () => {
  it("shows an ISO date as 'vie 27/11'", () => {
    expect(formatDay("2026-11-27")).toBe("vie 27/11");
    expect(formatDay("2026-11-30")).toBe("lun 30/11");
  });
  it("accepts an ISO timestamp", () => {
    expect(formatDay("2026-11-26T08:05:00")).toBe("jue 26/11");
  });
  it("passes unknown shapes through", () => {
    expect(formatDay("mañana")).toBe("mañana");
    expect(formatDay("")).toBe("");
  });
});
