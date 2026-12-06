import { describe, expect, it } from "vitest";
import { giftProblem } from "./gift-rules";

describe("giftProblem", () => {
  it("accepts money for the first 10 people", () => expect(giftProblem({ kind: "money", amount: 5000, limit: 10 })).toBeNull());
  it("needs at least one person", () => expect(giftProblem({ kind: "money", amount: 5000, limit: 0 })).not.toBeNull());
  it("needs a positive amount", () => expect(giftProblem({ kind: "money", amount: 0, limit: 5 })).not.toBeNull());
  it("needs a promo code", () => expect(giftProblem({ kind: "promo", code: "", limit: 5 })).not.toBeNull());
  it("accepts a promo code", () => expect(giftProblem({ kind: "promo", code: "BONUS50", limit: 5 })).toBeNull());
});
