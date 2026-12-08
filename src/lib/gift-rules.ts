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

/** A planned gift: weekday -1 = every day, 0 = Sunday … 6 = Saturday; time in Tashkent. */
export type GiftPlan = { weekday: number; hour: number; minute: number; lastRun: string | null };

const TASHKENT_MS = 5 * 3600_000;

/** Tashkent date (YYYY-MM-DD) when the plan should run now, or null when it is not due. */
export function planDueDay(p: GiftPlan, now: Date = new Date()): string | null {
  const t = new Date(now.getTime() + TASHKENT_MS);
  const day = t.toISOString().slice(0, 10);
  if (p.lastRun && p.lastRun >= day) return null;
  if (p.weekday >= 0 && t.getUTCDay() !== p.weekday) return null;
  if (t.getUTCHours() * 60 + t.getUTCMinutes() < p.hour * 60 + p.minute) return null;
  return day;
}
