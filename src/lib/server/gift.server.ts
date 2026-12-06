// Gift button: the first N people who tap it get bonus money (tg_users.balance) or a promo code.
// One claim per person (primary key) and the count is checked under a row lock — never over the limit.
import { maybeOne, sql } from "./db.server";
import type { Gift } from "@/lib/gift-rules";

export async function createGift(g: Gift): Promise<string> {
  const r = await sql<{ id: string }[]>`insert into public.gifts (kind, amount, code, max_people)
    values (${g.kind}, ${g.kind === "money" ? g.amount : 0}, ${g.kind === "promo" ? g.code.trim().toUpperCase() : null}, ${g.limit}) returning id`;
  return r[0]!.id;
}

export type GiftClaim =
  | { kind: "money"; amount: number; balance: number }
  | { kind: "promo"; code: string }
  | { kind: "already" }
  | { kind: "over" }
  | { kind: "missing" };

export async function claimGift(id: string, userId: number): Promise<GiftClaim> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return { kind: "missing" };
  return sql.begin(async (tx) => {
    const g = (await tx`select kind, amount::float8 as amount, code, max_people, claimed from public.gifts where id = ${id} for update`)[0];
    if (!g) return { kind: "missing" } as const;
    const mine = await tx`select 1 from public.gift_claims where gift_id = ${id} and user_id = ${userId}`;
    if (mine.length) return { kind: "already" } as const;
    if (Number(g["claimed"]) >= Number(g["max_people"])) return { kind: "over" } as const;
    await tx`insert into public.gift_claims (gift_id, user_id) values (${id}, ${userId})`;
    await tx`update public.gifts set claimed = claimed + 1 where id = ${id}`;
    if (g["kind"] === "promo") return { kind: "promo", code: String(g["code"]) } as const;
    const amount = Number(g["amount"]);
    const rows = await tx`update public.tg_users set balance = balance + ${amount} where id = ${userId} returning balance::float8 as balance`;
    await tx`insert into public.transactions (user_id, type, status, amount, admin_note, source, processed_at)
      values (${userId}, 'adjustment', 'approved', ${amount}, 'Sovg''a tugmasi', 'gift', now())`;
    return { kind: "money", amount, balance: Number(rows[0]?.["balance"] ?? 0) } as const;
  });
}

export async function giftStats(id: string) {
  return maybeOne(sql<{ claimed: number; max_people: number }[]>`select claimed, max_people from public.gifts where id = ${id}`);
}
