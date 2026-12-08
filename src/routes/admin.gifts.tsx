import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { CalendarClock, Gift as GiftIcon, Loader2, MessageCircle, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { adminSupportReply, adminDeleteGiftPlan, adminGiftsOverview, adminGiftToChannel, adminSaveGiftPlan } from "@/lib/admin.functions";
import { giftProblem, type Gift } from "@/lib/gift-rules";
import { formatDateTime, formatSom } from "@/lib/format";
import { cn } from "@/lib/utils";
import { errMsg, PageTitle } from "@/components/admin/shared";

export const Route = createFileRoute("/admin/gifts")({
  head: () => ({ meta: [
    { title: "Sovg'alar va yordam — Kassa 24/7" },
    { name: "description", content: "Kanal sovg'alari, Toshkent vaqtidagi sovg'a rejalari va mijozlarga yordam." },
    { property: "og:title", content: "Sovg'alar va yordam — Kassa 24/7" },
    { property: "og:description", content: "Kassa 24/7 admin panelida sovg'alar va yordam chati." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: GiftsPage,
});

const inputCls = "h-10 w-full rounded-xl border border-input bg-background/60 px-3 text-sm outline-none transition focus:border-ring";
const DAYS = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
const dayLabel = (d: number) => (d < 0 ? "Har kuni" : DAYS[d]);
const num = (v: string) => Number(v.replace(/\D/g, ""));

function GiftSection({ tone, icon, title, sub, children }: { tone: string; icon: ReactNode; title: string; sub: string; children: ReactNode }) {
  return (
    <section className={cn("gift-section min-w-0 border-t-4 p-5", tone)}>
      <div className="mb-4 flex items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-secondary text-foreground shadow-inner">{icon}</div>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground">{sub}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

type GiftForm = { kind: "money" | "promo"; amount: string; code: string; limit: string };
const emptyGift: GiftForm = { kind: "money", amount: "", code: "", limit: "" };
const toGift = (f: GiftForm): Gift => (f.kind === "money" ? { kind: "money", amount: num(f.amount), limit: num(f.limit) } : { kind: "promo", code: f.code.trim().toUpperCase(), limit: num(f.limit) });

function GiftFields({ f, set }: { f: GiftForm; set: (f: GiftForm) => void }) {
  return (
    <>
      <div className="flex gap-2">
        {(["money", "promo"] as const).map((k) => (
          <Button key={k} type="button" onClick={() => set({ ...f, kind: k })}
            className={cn("flex-1 rounded-xl px-3 py-2 text-sm font-semibold transition", f.kind === k ? "bg-foreground text-background" : "bg-secondary text-foreground hover:bg-accent")}>
            {k === "money" ? "💰 Pul" : "🎟 Promokod"}
          </Button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {f.kind === "money" ? (
          <input className={inputCls} inputMode="numeric" placeholder="Har biriga summa, so'm" value={f.amount} onChange={(e) => set({ ...f, amount: e.target.value })} />
        ) : (
          <input className={cn(inputCls, "uppercase")} placeholder="Promokod" value={f.code} onChange={(e) => set({ ...f, code: e.target.value })} />
        )}
        <input className={inputCls} inputMode="numeric" placeholder="Necha kishi oladi" value={f.limit} onChange={(e) => set({ ...f, limit: e.target.value })} />
      </div>
    </>
  );
}

function GiftsPage() {
  const qc = useQueryClient();
  const loadOverview = useServerFn(adminGiftsOverview);
  const sendChannel = useServerFn(adminGiftToChannel);
  const saveGiftPlan = useServerFn(adminSaveGiftPlan);
  const deleteGiftPlan = useServerFn(adminDeleteGiftPlan);
  const sendSupportReply = useServerFn(adminSupportReply);
  const q = useQuery({ queryKey: ["admin-gifts"], queryFn: () => loadOverview(), refetchInterval: 15000 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-gifts"] });

  // Channel post
  const [cg, setCg] = useState(emptyGift);
  const [channel, setChannel] = useState<string | null>(null);
  const [cText, setCText] = useState("🎁 Sovg'a! Birinchi bosganlar oladi 👇");
  const [cBtn, setCBtn] = useState("");
  const [replyUser, setReplyUser] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const ch = channel ?? q.data?.channel ?? "";

  const postChannel = async () => {
    const g = toGift(cg);
    const p = giftProblem(g);
    if (p) { toast.error(p); return; }
    setBusy("channel");
    try {
      await sendChannel({ data: { gift: g, channel: ch, text: cText, buttonText: cBtn } });
      toast.success("Kanalga chiqdi 🎉");
      setCg(emptyGift);
      refresh();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  // Plan
  const [pg, setPg] = useState(emptyGift);
  const [weekday, setWeekday] = useState(6);
  const [time, setTime] = useState("20:00");
  const [target, setTarget] = useState<"bot" | "channel">("bot");
  const [pText, setPText] = useState("🎁 Haftalik sovg'a! Tezroq bosing 👇");
  const savePlan = async () => {
    const g = toGift(pg);
    const p = giftProblem(g);
    if (p) { toast.error(p); return; }
    const [h, m] = time.split(":").map(Number);
    setBusy("plan");
    try {
      await saveGiftPlan({ data: { id: null, weekday, hour: h ?? 20, minute: m ?? 0, gift: g, text: pText, button_text: "", target, channel: ch, is_active: true } });
      toast.success("Reja saqlandi");
      setPg(emptyGift);
      refresh();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };
  const togglePlan = async (p: NonNullable<typeof q.data>["plans"][number]) => {
    try {
      await saveGiftPlan({
        data: { id: p.id, weekday: p.weekday, hour: p.hour, minute: p.minute, text: p.text, button_text: p.button_text, target: p.target, channel: p.channel, is_active: !p.is_active,
          gift: p.kind === "money" ? { kind: "money", amount: p.amount, limit: p.max_people } : { kind: "promo", code: p.code ?? "", limit: p.max_people } },
      });
      refresh();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  const removePlan = async (id: string) => {
    if (!confirm("Rejani o'chirasizmi?")) return;
    await deleteGiftPlan({ data: { id } }).catch((e) => toast.error(errMsg(e)));
    refresh();
  };

  const reply = async () => {
    if (!replyUser || !replyText.trim()) return;
    setBusy("reply");
    try { await sendSupportReply({ data: { userId: replyUser, text: replyText.trim() } });
      setReplyText(""); setReplyUser(null); toast.success("Javob yuborildi"); refresh();
    } catch(e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };

  return (
    <div>
      <PageTitle title="Sovg'alar" sub="Kanalga sovg'a, rejali sovg'alar va mijozlar savollari" icon="gift" />
      {q.error && <p role="alert" className="mb-4 text-destructive">{errMsg(q.error)}</p>}
      {q.isPending && <Loader2 aria-label="Yuklanmoqda" className="mb-4 size-5 animate-spin" />}
      <div className="grid gap-6 xl:grid-cols-2">
        <GiftSection tone="gift-channel" icon={<Send className="size-5" />} title="Kanalga sovg'a posti" sub="Birinchi bosganlar oladi, har kim 1 marta">
          <div className="space-y-2">
            <input className={inputCls} placeholder="@kanalingiz" value={ch} onChange={(e) => setChannel(e.target.value)} />
            <GiftFields f={cg} set={setCg} />
            <textarea className={cn(inputCls, "h-20 py-2")} value={cText} onChange={(e) => setCText(e.target.value)} />
            <input className={inputCls} placeholder="Tugma nomi (bo'sh = 🎁 Sovg'ani olish)" value={cBtn} onChange={(e) => setCBtn(e.target.value)} />
            <p className="text-xs text-muted-foreground">Bot kanalda admin bo'lishi kerak.</p>
            <Button onClick={postChannel} disabled={busy === "channel"} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-foreground font-bold text-background transition hover:bg-accent disabled:opacity-60">
              {busy === "channel" ? <Loader2 className="size-4 animate-spin" /> : <GiftIcon className="size-4" />} Kanalga chiqarish
            </Button>
          </div>
        </GiftSection>

        <GiftSection tone="gift-schedule" icon={<CalendarClock className="size-5" />} title="Rejali sovg'a" sub="Toshkent vaqti · UTC+5">
          <div className="space-y-2">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <select className={inputCls} value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
                <option value={-1}>Har kuni</option>
                {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
              <input type="time" className={cn(inputCls, "w-32")} value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
            <div className="flex gap-2">
              {(["bot", "channel"] as const).map((t) => (
                <Button key={t} type="button" onClick={() => setTarget(t)} className={cn("flex-1 rounded-xl px-3 py-2 text-sm font-semibold", target === t ? "bg-foreground text-background" : "bg-secondary text-foreground")}>
                  {t === "bot" ? "🤖 Bot mijozlariga" : `📢 Kanalga ${ch}`}
                </Button>
              ))}
            </div>
            <GiftFields f={pg} set={setPg} />
            <textarea className={cn(inputCls, "h-16 py-2")} value={pText} onChange={(e) => setPText(e.target.value)} />
            <Button onClick={savePlan} disabled={busy === "plan"} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-foreground font-bold text-background hover:bg-accent disabled:opacity-60">
              {busy === "plan" ? <Loader2 className="size-4 animate-spin" /> : <CalendarClock className="size-4" />} Rejaga qo'shish
            </Button>
            <div className="space-y-2 pt-2">
              {q.data?.plans.map((p) => (
                <div key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl bg-background/60 p-3 text-sm text-foreground">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">
                      {dayLabel(p.weekday)} {String(p.hour).padStart(2, "0")}:{String(p.minute).padStart(2, "0")} · {p.kind === "money" ? `${formatSom(p.amount)} so'm` : `🎟 ${p.code}`} × {p.max_people}
                    </div>
                    <div className="text-xs text-muted-foreground">{p.target === "channel" ? `Kanal ${p.channel}` : "Bot mijozlari"}{p.last_run ? ` · oxirgi: ${p.last_run}` : ""}</div>
                    {p.last_error && <p role="alert" className="mt-1 text-warning">{p.last_error}</p>}
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Button onClick={() => togglePlan(p)} className={cn("rounded-lg px-2.5 py-1 text-xs font-bold", p.is_active ? "bg-success text-background" : "bg-secondary")}>{p.is_active ? "Yoqilgan" : "O'chiq"}</Button>
                    <Button onClick={() => removePlan(p.id)} className="rounded-lg bg-destructive p-1.5" aria-label="O'chirish"><Trash2 className="size-4" /></Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </GiftSection>

        <GiftSection tone="gift-history" icon={<GiftIcon className="size-5" />} title="Oxirgi sovg'alar" sub="Nechta kishi olgani">
          <div className="space-y-2">
            {!q.data?.gifts.length && <p className="text-sm text-muted-foreground">Hali sovg'a berilmagan.</p>}
            {q.data?.gifts.map((g) => (
              <div key={g.id} className="rounded-xl bg-background/60 p-3 text-sm text-foreground">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">{g.kind === "money" ? `💰 ${formatSom(g.amount)} so'm` : `🎟 ${g.code}`}</span>
                  <span className="tabular-nums">{g.claimed} / {g.max_people}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-success" style={{ width: `${Math.min(100, (g.claimed / Math.max(1, g.max_people)) * 100)}%` }} />
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{formatDateTime(g.created_at)}</div>
              </div>
            ))}
          </div>
        </GiftSection>

        <GiftSection tone="gift-support" icon={<MessageCircle className="size-5" />} title="Mijozlar savollari" sub="Mijozlar bilan suhbatlar">
          <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
            {!q.data?.support.length && <p className="text-sm text-muted-foreground">Hali savol yo'q.</p>}
            {q.data?.support.map((m) => (
              <div key={m.id} className={cn("rounded-xl p-3 text-sm text-foreground", m.from_admin ? "ml-6 bg-success/15" : "mr-6 bg-background/60")}>
                <div className="mb-1 text-xs text-muted-foreground">{m.from_admin ? "↩️ Admin javobi → " : "👤 "}{m.name ?? m.user_id} · {formatDateTime(m.created_at)}</div>
                <div className="whitespace-pre-wrap break-words">{m.text}</div>
                {!m.from_admin && <Button variant="ghost" size="sm" className="mt-2" onClick={() => { setReplyUser(m.user_id); setReplyText(""); }}><MessageCircle /> Javob berish</Button>}
              </div>
            ))}
          </div>
          {replyUser && <div className="mt-4 space-y-2 border-t border-border pt-3">
            <p className="text-sm">Javob: {replyUser}</p>
            <textarea aria-label="Javob matni" maxLength={3500} className={cn(inputCls, "h-24 py-2")} value={replyText} onChange={e => setReplyText(e.target.value)} />
            <div className="flex gap-2"><Button disabled={busy === "reply" || !replyText.trim()} onClick={reply}><Send /> Yuborish</Button>
              <Button variant="ghost" onClick={() => setReplyUser(null)}>Bekor qilish</Button></div>
          </div>}
        </GiftSection>
      </div>
    </div>
  );
}
