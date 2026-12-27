"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sql } from "@/lib/db";
import { getOrder, logEvent, moveOrder, notifyStage, normPhone } from "@/lib/orders";
import { WORK, buildRoute, dayPlus, nextStage, prevStage, som, stageLabel, type Stage } from "@/lib/stages";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const money = (s: string) => (/^\d{1,9}$/.test(s) ? Number(s) : NaN);
const show = (id: number, msg = ""): never => redirect(`/orders/${id}${msg ? `?msg=${encodeURIComponent(msg)}` : ""}`);

export async function createOrder(f: FormData) {
  const contact = Number(str(f, "contact")) || null;
  const [client, what, qty, due] = [str(f, "client"), str(f, "what"), str(f, "qty"), str(f, "due")];
  const total = money(str(f, "total"));
  const paid = money(str(f, "paid") || "0");
  const bad = !client || !what || !qty ? "Кардарды, ишти жана санын жазыңыз"
    : !isDate(due) ? "Даяр боло турган күндү тандаңыз"
    : Number.isNaN(total) || Number.isNaN(paid) ? "Сумманы сан менен жазыңыз"
    : paid > total ? "Аванс баасынан көп болбойт" : "";
  if (bad) redirect(`/orders/new?${contact ? `contact=${contact}&` : ""}msg=${encodeURIComponent(bad)}`);
  const kind = str(f, "kind");
  const route = buildRoute({ design: f.get("design") === "on", cal: kind === "sub" || kind === "flag", sew: kind === "flag" });
  const [o] = await sql<{ id: number }[]>`
    INSERT INTO orders (contact_id, client, phone, what, qty, route, due, total, paid)
    VALUES (${contact}, ${client}, ${normPhone(str(f, "phone"))}, ${what}, ${qty}, ${route}, ${due}, ${total}, ${paid})
    RETURNING id`;
  await logEvent(o.id, "Заказ ачылды");
  if (paid) await logEvent(o.id, `Аванс: ${som(paid)}`, "money");
  show(o.id);
}

/** Менеджердин баскычтары: next (жаңы → кийинки, макет макбул, кызматкердин ордуна бүтүрүү), fix, back. */
export async function step(id: number, from: Stage, kind: "next" | "fix" | "back") {
  const o = await getOrder(id);
  if (!o || o.stage !== from) return show(id, "Заказ ушул арада жылып кетиптир, азыркы абалын караңыз");
  const to = kind === "next" ? nextStage(o.route, from) : kind === "fix" ? "design" : prevStage(o.route, from);
  if (!to || to === "done" || (kind === "fix" && from !== "approve")) return show(id);
  const note = kind === "back" ? `Менеджер «${stageLabel(to)}» этабына кайтарды`
    : kind === "fix" ? "Кардар макетти оңдотууну сурады"
    : from === "approve" ? "Кардар макетти бекитти"
    : WORK[from] ? `${WORK[from]} (менеджер белгиледи)` : `«${stageLabel(to)}» этабына берилди`;
  if ((await moveOrder(o, to, note)) && !(kind === "back" && to === "ready")) after(() => notifyStage(id));
  revalidatePath("/orders");
  show(id);
}

export async function addPayment(id: number, f: FormData) {
  const sum = money(str(f, "sum"));
  if (!(sum > 0)) return show(id, "Сумманы жазыңыз");
  const rows = await sql`UPDATE orders SET paid = paid + ${sum} WHERE id = ${id} AND paid + ${sum} <= total RETURNING id`;
  if (!rows.length) return show(id, "Бул сумма калган карыздан көп");
  await logEvent(id, `Төлөм: ${som(sum)}`, "money");
  show(id);
}

export async function giveOrder(id: number, f: FormData) {
  const o = await getOrder(id);
  if (!o || o.stage !== "ready") return show(id);
  const sum = money(str(f, "sum") || "0");
  const left = o.total - o.paid - sum;
  const debtDue = str(f, "debt_due");
  if (Number.isNaN(sum) || left < 0) return show(id, "Сумманы текшериңиз: калганынан көп болбойт");
  if (left > 0 && (!isDate(debtDue) || debtDue < dayPlus())) return show(id, "Толук төлөнгөн жок: карызды качан төлөй турганын тандаңыз");
  const rows = await sql`
    UPDATE orders SET stage = 'done', done_at = now(), taken_by = NULL, paid = paid + ${sum},
      debt_due = ${left > 0 ? debtDue : null}
    WHERE id = ${id} AND stage = 'ready' AND paid = ${o.paid} RETURNING id`;
  if (!rows.length) return show(id, "Заказ ушул арада өзгөрүп кетиптир, кайра караңыз");
  if (sum) await logEvent(id, `Төлөм: ${som(sum)}`, "money");
  await logEvent(id, "Кардарга тапшырылды");
  await logEvent(id, left ? `Карызга кетти: ${som(left)}` : "Толук төлөндү", "money");
  show(id);
}

export async function managerNote(id: number, f: FormData) {
  const text = str(f, "text").slice(0, 1000);
  if (text) await logEvent(id, `Менеджер: ${text}`, "note");
  show(id);
}
