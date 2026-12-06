// "Sovg'a tugmasi": a broadcast whose button gives the first N people bonus money or a promo code.
export type Gift = { kind: "money"; amount: number; limit: number } | { kind: "promo"; code: string; limit: number };

export const GIFT_MAX_PEOPLE = 100_000;
export const GIFT_MAX_AMOUNT = 10_000_000;

/** Why a gift can't be sent, or null when it is fine. */
export function giftProblem(g: Gift): string | null {
  if (!Number.isInteger(g.limit) || g.limit < 1) return "Necha kishi olishini yozing";
  if (g.limit > GIFT_MAX_PEOPLE) return `Ko'pi bilan ${GIFT_MAX_PEOPLE} kishi`;
  if (g.kind === "money") {
    if (!Number.isInteger(g.amount) || g.amount < 1) return "Har biriga beriladigan summani yozing";
    if (g.amount > GIFT_MAX_AMOUNT) return "Summa juda katta";
  } else if (!/^[A-Z0-9_-]{2,40}$/.test(g.code.trim().toUpperCase())) return "Promokodni tanlang";
  return null;
}

/** Callback data on the gift button. */
export const giftCallback = (id: string) => `gv:${id}`;
