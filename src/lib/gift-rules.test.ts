import { describe, expect, it } from "vitest";
import { giftProblem } from "./gift-rules";

describe("giftProblem", () => {
  it("accepts money for the first 10 people", () => expect(giftProblem({ kind: "money", amount: 5000, limit: 10 })).toBeNull());
  it("needs at least one person", () => expect(giftProblem({ kind: "money", amount: 5000, limit: 0 })).not.toBeNull());
  it("needs a positive amount", () => expect(giftProblem({ kind: "money", amount: 0, limit: 5 })).not.toBeNull());
  it("needs a promo code", () => expect(giftProblem({ kind: "promo", code: "", limit: 5 })).not.toBeNull());
  it("accepts a promo code", () => expect(giftProblem({ kind: "promo", code: "BONUS50", limit: 5 })).toBeNull());
});

import { planDueDay } from "./gift-rules";
describe("planDueDay", () => {
  // 2026-12-05 is a Saturday; 15:00 UTC = 20:00 Tashkent
  const sat20 = new Date("2026-12-05T15:00:00Z");
  it("runs Saturday 20:00 at 20:00", () => expect(planDueDay({ weekday: 6, hour: 20, minute: 0, lastRun: null }, sat20)).toBe("2026-12-05"));
  it("not before the time", () => expect(planDueDay({ weekday: 6, hour: 20, minute: 30, lastRun: null }, sat20)).toBeNull());
  it("not on another weekday", () => expect(planDueDay({ weekday: 1, hour: 10, minute: 0, lastRun: null }, sat20)).toBeNull());
  it("only once a day", () => expect(planDueDay({ weekday: -1, hour: 10, minute: 0, lastRun: "2026-12-05" }, sat20)).toBeNull());
  it("every day plan runs", () => expect(planDueDay({ weekday: -1, hour: 10, minute: 0, lastRun: "2026-12-04" }, sat20)).toBe("2026-12-05"));
});
