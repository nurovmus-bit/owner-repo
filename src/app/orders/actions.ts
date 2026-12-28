"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sql } from "@/lib/db";
import { closeDraft } from "@/lib/drafts";
import { attachFile } from "@/lib/files";
import { getOrder, logEvent, setPrintLink, toManagers, moveOrder, notifyStage, normPhone, sendDesign } from "@/lib/orders";
import { dm, WORK, buildRoute, dayPlus, nextStage, prevStage, som, stageLabel, type Stage } from "@/lib/stages";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const money = (s: string) => (/^\d{1,9}$/.test(s) ? Number(s) : NaN);
const show = (id: number, msg = ""): never => redirect(`/orders/${id}${msg ? `?msg=${encodeURIComponent(msg)}` : ""}`);

/** Белгиленген сүрөттөрдү тиркейт: ушул кардардыкы гана. */
async function attachPicked(id: number, contact: number | null, f: FormData) {
  const ids = f.getAll("file").map(Number).filter(Number.isSafeInteger);
  if (!contact || !ids.length) return 0;
  const own = await sql<{ id: number }[]>`SELECT id FROM files WHERE contact_id = ${contact} AND id = ANY(${ids}::bigint[]) ORDER BY id`;
  for (const x of own) await attachFile(id, x.id, "ref", "Менеджер");
  if (own.length) await logEvent(id, `Кардардын файлдары кошулду: ${own.length}`);
  return own.length;
}

export async function createOrder(f: FormData) {
  const contact = Number(str(f, "contact")) || null;
  const [client, what, qty, due] = [str(f, "client"), str(f, "what"), str(f, "qty"), str(f, "due")];
  const total = money(str(f, "total"));
  const paid = money(str(f, "paid") || "0");
  const bad = !client || !what || !qty ? "Кардарды, ишти жана санын жазыңыз"
    : !isDate(due) ? "Даяр боло турган күндү тандаңыз"
    : Number.isNaN(total) || Number.isNaN(paid) ? "Сумманы сан менен жазыңыз"
    : paid > total ? "Аванс баасынан көп болбойт" : "";
  const draft = Number(str(f, "draft")) || 0;
  if (bad) redirect(`/orders/new?${draft ? `draft=${draft}&` : ""}${contact ? `contact=${contact}&` : ""}msg=${encodeURIComponent(bad)}`);
  const kind = str(f, "kind");
  const route = buildRoute({ design: f.get("design") === "on", cal: kind === "sub" || kind === "flag", sew: kind === "flag" });
  const [o] = await sql<{ id: number }[]>`
    INSERT INTO orders (contact_id, client, phone, what, qty, route, due, total, paid)
    VALUES (${contact}, ${client}, ${normPhone(str(f, "phone"))}, ${what}, ${qty}, ${route}, ${due}, ${total}, ${paid})
    RETURNING id`;
  await logEvent(o.id, draft ? "Заказ ачылды (боттун долбоорунан)" : "Заказ ачылды");
  if (draft) await closeDraft(draft, "used", o.id);
  await attachPicked(o.id, contact, f);
  if (paid) await logEvent(o.id, `Аванс: ${som(paid)}`, "money");
  show(o.id);
}

/** Менеджердин баскычтары: next (жаңы → кийинки, макет макбул, кызматкердин ордуна бүтүрүү), fix, back. */
export async function step(id: number, from: Stage, kind: "next" | "fix" | "back", f: FormData) {
  const o = await getOrder(id);
  if (!o || o.stage !== from) return show(id, "Заказ ушул арада жылып кетиптир, азыркы абалын караңыз");
  const to = kind === "next" ? nextStage(o.route, from) : kind === "fix" ? "design" : prevStage(o.route, from);
  if (!to || to === "done" || (kind === "fix" && from !== "approve")) return show(id);
  const note = kind === "back" ? `Менеджер «${stageLabel(to)}» этабына кайтарды`
    : kind === "fix" ? "Кардар макетти оңдотууну сурады"
    : from === "approve" ? "Кардар макетти бекитти"
    : WORK[from] ? `${WORK[from]} (менеджер белгиледи)` : `«${stageLabel(to)}» этабына берилди`;
  const fix = kind === "fix" ? str(f, "text").slice(0, 1000) : "";
  if ((await moveOrder(o, to, note)) && !(kind === "back" && to === "ready")) {
    if (fix) await logEvent(id, `Оңдоо керек: ${fix}`, "note");
    after(() => notifyStage(id, kind === "fix" ? `✏️ Макетти оңдоо керек${fix ? `: ${fix.slice(0, 300)}` : ""}` : undefined));
  }
  revalidatePath("/orders");
  show(id);
}

export async function addPayment(id: number, f: FormData) {
  const sum = money(str(f, "sum"));
  if (!(sum > 0)) return show(id, "Сумманы жазыңыз");
  const rows = await sql`UPDATE orders SET paid = paid + ${sum} WHERE id = ${id} AND paid + ${sum} <= total RETURNING id`;
  if (!rows.length) return show(id, "Бул сумма калган карыздан көп");
  await logEvent(id, `Төлөм: ${som(sum)}`, "money");
  const o = await getOrder(id);
  if (o?.stage === "done") {
    const left = o.total - o.paid;
    await toManagers(o, `💰 №${id} карыз төлөндү · ${o.client}\nТөлөндү: ${som(sum)}\n${left ? `Дагы калды: ${som(left)}` : "Карыз толук жабылды"}`);
  }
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
  const n = parseInt(o.qty, 10);
  const unit = n > 0 && o.total % n === 0 ? ` (1 даана: ${som(o.total / n)})` : n > 0 ? ` (1 даана ≈ ${som(Math.round(o.total / n))})` : "";
  await toManagers(o,
    `${left ? "🟠" : "✅"} №${id} тапшырылды · ${o.client}\n` +
    `${o.what}\nСаны: ${o.qty}\nСуммасы: ${som(o.total)}${unit}\n` +
    `Төлөндү: ${som(o.paid + sum)}${sum && o.paid ? ` (азыр ${som(sum)})` : ""}\n` +
    (left ? `Карыз: ${som(left)} — ${dm(debtDue)} чейин төлөйт` : "Толук төлөндү"));
  show(id);
}

export async function managerNote(id: number, f: FormData) {
  const text = str(f, "text").slice(0, 1000);
  if (text) await logEvent(id, `Менеджер: ${text}`, "note");
  show(id);
}

export async function sendToClient(id: number) {
  show(id, await sendDesign(id));
}

export async function attachFromChat(id: number, f: FormData) {
  const o = await getOrder(id);
  const n = o ? await attachPicked(id, o.contact_id, f) : 0;
  show(id, n ? "" : "Сүрөттөрдү белгилеңиз");
}

/** Заказдан гана алып салат, чатта кала берет. */
export async function detachFile(id: number, fileId: number) {
  const r = await sql`DELETE FROM order_files WHERE order_id = ${id} AND file_id = ${fileId} RETURNING file_id`;
  if (r.length) await logEvent(id, "Менеджер бир файлды алып салды");
  show(id);
}

/** Боттун заказ долбоорун керексиз деп өчүрүү. */
export async function dismissDraft(id: number) {
  await closeDraft(id, "dismissed");
  revalidatePath("/orders");
}

/** Печать файлы кайда сакталганын жазуу (файлдын өзүн жүктөбөй). */
export async function savePrintLink(id: number, f: FormData) {
  const err = await setPrintLink(id, str(f, "link"), "Менеджер");
  show(id, err ?? "");
}
