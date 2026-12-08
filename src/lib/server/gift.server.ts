// Gift button: the first N people who tap it get bonus money (tg_users.balance) or a promo code.
// One claim per person (primary key) and the count is checked under a row lock — never over the limit.
import { maybeOne, sql } from "./db.server";
import type { Gift } from "@/lib/gift-rules";

export async function createGift(g: Gift): Promise<string> {
  const r = await sql<{ id: string }[]>`insert into public.gifts (kind, amount, code, max_people)
    values (${g.kind}, ${g.kind === "money" ? g.amount : 0}, ${g.kind === "promo" ? g.code.trim().toUpperCase() : null}, ${g.limit}) returning id`;
  const row = r[0];
  if (!row) throw new Error("Sovg'a yaratilmadi");
  return row.id;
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

// ---------- Channel post and planned gifts ----------
import { tg } from "./telegram.server";
import { getSettings, publicBase } from "./settings.server";
import { startBroadcast } from "./broadcast.server";
import { inBackground } from "./notify.server";
import { giftCallback, planDueDay } from "@/lib/gift-rules";
import { toTelegramHtml } from "@/lib/broadcast-rules";

/** "@name", "https://t.me/name" or "-100…" → chat id for the Bot API. */
export function channelChat(raw: string): string | null {
  const v = raw.trim().replace(/^https?:\/\/t\.me\//i, "").replace(/^@/, "");
  if (/^-100\d+$/.test(v)) return v;
  if (/^[A-Za-z][A-Za-z0-9_]{3,}$/.test(v)) return `@${v}`;
  return null;
}

export async function postGiftToChannel(channel: string, text: string, buttonText: string, giftId: string) {
  const chat = channelChat(channel);
  if (!chat) throw new Error("Kanal manzilini @kanal ko'rinishida yozing");
  await tg("sendMessage", {
    chat_id: chat,
    text: toTelegramHtml(text) || "🎁",
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[{ text: buttonText.trim() || "🎁 Sovg'ani olish", callback_data: giftCallback(giftId), style: "success" }]] },
  });
}

export type PlanRow = {
  id: string;
  weekday: number;
  hour: number;
  minute: number;
  kind: "money" | "promo";
  amount: number;
  code: string | null;
  max_people: number;
  text: string;
  button_text: string;
  target: "bot" | "channel";
  channel: string;
  is_active: boolean;
  last_run: string | null;
  last_error: string | null;
};

const PLAN_COLS = () => sql`id, weekday, hour, minute, kind, amount::float8 as amount, code, max_people, text, button_text, target, channel, is_active, to_char(last_run, 'YYYY-MM-DD') as last_run, last_error`;

export const listPlans = () => sql<PlanRow[]>`select ${PLAN_COLS()} from public.gift_plans order by weekday, hour, minute`;

export async function savePlan(p: Omit<PlanRow, "id" | "last_run" | "last_error"> & { id?: string | null }) {
  if (p.id) {
    await sql`update public.gift_plans set weekday = ${p.weekday}, hour = ${p.hour}, minute = ${p.minute}, kind = ${p.kind}, amount = ${p.amount},
      code = ${p.code}, max_people = ${p.max_people}, text = ${p.text}, button_text = ${p.button_text}, target = ${p.target}, channel = ${p.channel},
      is_active = ${p.is_active} where id = ${p.id}`;
    return;
  }
  await sql`insert into public.gift_plans (weekday, hour, minute, kind, amount, code, max_people, text, button_text, target, channel, is_active)
    values (${p.weekday}, ${p.hour}, ${p.minute}, ${p.kind}, ${p.amount}, ${p.code}, ${p.max_people}, ${p.text}, ${p.button_text}, ${p.target}, ${p.channel}, ${p.is_active})`;
}

export const deletePlan = (id: string) => sql`delete from public.gift_plans where id = ${id}`;

/** Sends every plan that is due; each plan's day is claimed first so two servers never send twice. */
export async function runDuePlans(base: string) {
  const plans = await sql<PlanRow[]>`select ${PLAN_COLS()} from public.gift_plans where is_active`;
  for (const p of plans) {
    const day = planDueDay({ weekday: p.weekday, hour: p.hour, minute: p.minute, lastRun: p.last_run });
    if (!day) continue;
    const claimed = await sql`update public.gift_plans set last_run = ${day}::date, last_error = null where id = ${p.id} and (last_run is null or last_run < ${day}::date) returning id`;
    if (!claimed.length) continue;
    try {
      const id = await createGift(p.kind === "money" ? { kind: "money", amount: p.amount, limit: p.max_people } : { kind: "promo", code: p.code ?? "", limit: p.max_people });
      const btn = p.button_text.trim() || "🎁 Sovg'ani olish";
      if (p.target === "channel") await postGiftToChannel(p.channel, p.text, btn, id);
      else await startBroadcast({ text: p.text || "🎁", mediaPath: null, mediaType: null, buttonText: btn, buttonUrl: `cb:${giftCallback(id)}` }, "all", base);
    } catch (e) {
      await sql`update public.gift_plans set last_error = ${"Yuborilmadi yoki javob noma'lum. Kanal ruxsatlari va bot ulanishini tekshiring."} where id = ${p.id}`;
      console.error("[gift-plan]", p.id, e);
    }
  }
}

let planTimer: ReturnType<typeof setInterval> | undefined;
let lastPlanCheck = 0;

/** Every minute on Railway, and (throttled) on bot updates / panel opens. */
export function startGiftPlanWatcher() {
  if (!process.env["RAILWAY_ENVIRONMENT"]) return;
  const run = async () => {
    const s = await getSettings();
    await runDuePlans(publicBase(s));
  };
  if (!planTimer && process.env["RAILWAY_ENVIRONMENT"]) planTimer = setInterval(() => void run().catch((e) => console.error("[gift-plan]", e)), 60_000);
  if (Date.now() - lastPlanCheck < 60_000) return;
  lastPlanCheck = Date.now();
  inBackground("gift-plans", run);
}
