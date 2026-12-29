"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { sql } from "@/lib/db";
import { closeDraft } from "@/lib/drafts";
import { METHODS, PAY_METHODS, ensureSync, pullPaid, recordPay, syncOrder } from "@/lib/sync";
import { attachFile } from "@/lib/files";
import { tzFilled, tzFromForm } from "@/lib/tz";
import { getOrder, logEvent, setPrintLink, setShareQty, setTz, toManagers, moveOrder, notifyStage, normPhone, sendDesign } from "@/lib/orders";
import { dm, STAGES, WORK, buildRoute, dayPlus, nextStage, prevStage, som, stageLabel, type Stage } from "@/lib/stages";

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
  await ensureSync();
  const contact = Number(str(f, "contact")) || null;
  const [client, what, due] = [str(f, "client"), str(f, "what"), str(f, "due")];
  const method = METHODS.find((m) => m.v === str(f, "method"));
  const price = Number(str(f, "price"));
  const meter = method?.v === "DTF" || method?.v === "Сублимация";
  const unit = meter && str(f, "unit") === "meter" ? "meter" : "piece";
  // DTF пленка (метр менен): метри белгисиз болушу мүмкүн — печатник так жазат
  const film = method?.v === "DTF" && unit === "meter";
  const n = film && !str(f, "n") ? null : Number(str(f, "n"));
  const total = n == null ? 0 : Math.round(n * price);
  const draft = Number(str(f, "draft")) || 0;
  const cost = null; // себестоимость тапшырууда жазылат
  const odate = str(f, "odate");
  const bad = !client || !what ? "Кардарды жана ишти жазыңыз"
    : !method ? "Ыкмасын тандаңыз"
    : n != null && (!Number.isSafeInteger(n) || n <= 0 || n > 1e6) ? "Санын бүтүн сан менен жазыңыз"
    : !(price >= 0) || !Number.isSafeInteger(total) || total > 1e9 ? "Баасын сан менен жазыңыз"
    : !isDate(odate) || odate > dayPlus() ? "Датаны туура тандаңыз"
    : !isDate(due) ? "Даяр боло турган күндү тандаңыз" : "";
  if (bad || !method) redirect(`/orders/new?${draft ? `draft=${draft}&` : ""}${contact ? `contact=${contact}&` : ""}msg=${encodeURIComponent(bad)}`);
  const [flagKind, flagSize] = method.v === "flag" ? str(f, "flag").split("|") : [];
  const stock = method.v === "DTF" ? str(f, "stock").slice(0, 100) : "";
  const qty = n == null ? "метри печатта такталат" : `${n}${film ? " м (болжол)" : unit === "meter" ? " м" : " даана"}`;
  const on = (k: string) => f.get(k) === "on";
  const route = buildRoute({ design: on("design"), print: on("print"), cal: on("cal"), sew: on("sew") });
  const [o] = await sql<{ id: number }[]>`
    INSERT INTO orders (contact_id, client, phone, what, qty, route, due, total, paid,
      method, unit, n, price, stock_item_id, stock_label, flag_kind, flag_size, tamga_client_id, cost, odate)
    VALUES (${contact}, ${client}, ${normPhone(str(f, "phone"))}, ${what}, ${qty}, ${route}, ${due}, ${total}, 0,
      ${method.v}, ${unit}, ${n}, ${price}, ${stock || null}, ${stock ? str(f, "stock_label").slice(0, 200) : null},
      ${flagKind || null}, ${flagSize || null}, ${str(f, "tclient").slice(0, 100) || null}, ${method.v === "flag" ? null : cost}, ${odate})
    RETURNING id`;
  await logEvent(o.id, draft ? "Заказ ачылды (боттун долбоорунан)" : "Заказ ачылды");
  const tz = tzFromForm(f);
  if (tzFilled(tz) || str(f, "tz_link")) await setTz(o.id, tz, str(f, "tz_link"), "Менеджер");
  // Заказ ачылды — кардар «Сатылды» болот (жеке байланыштар өзгөрбөйт)
  if (contact) await sql`UPDATE contacts SET status = 'won', lost_reason = NULL WHERE id = ${contact} AND status <> 'personal'`;
  if (draft) await closeDraft(draft, "used", o.id);
  await attachPicked(o.id, contact, f);
  // Тамганын формасындагыдай кызматкерлер заказ ачканда белгиленсе — акысы ошол замат жазылат (кайра жазылбайт)
  if (method.v === "DTF" && !film && n != null) {
    const staff = await sql<{ id: number; name: string }[]>`SELECT id, name FROM staff WHERE active AND role IN ('print', 'cal') AND tamga_worker_id IS NOT NULL`;
    for (const s of staff.filter((x) => f.get(`w_${x.id}`) === "on")) {
      const r = str(f, `wr_${s.id}`);
      const rate = r === "" ? null : Number(r);
      if (rate != null && !(rate >= 0 && rate < 1e5)) continue;
      await sql`INSERT INTO worker_pay (order_id, staff_id, qty, rate) VALUES (${o.id}, ${s.id}, ${n}, ${rate}) ON CONFLICT (order_id, staff_id) DO NOTHING`;
      await logEvent(o.id, `Акы жазылды (менеджер): ${s.name}, ${n} даана${rate != null ? ` × ${rate} сом` : ""}`);
    }
  }
  if (method.v !== "flag") after(() => syncOrder(o.id));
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
  show(id, kind === "next" && (to === "print" || to === "design") && !tzFilled(o.tz) ? "⚠️ ТЗ толтурулган жок: печатник эмне кылуу керектигин билбей калышы мүмкүн. Төмөндөгү «📋 Тапшырма (ТЗ)» бөлүмүн толтуруңуз." : "");
}

/** Заказ барагынан этаптарды өзгөртүү. Азыркы этап өчүрүлсө, заказ кийинки белгиленген этапка өтөт. */
export async function setRoute(id: number, f: FormData) {
  const o = await getOrder(id);
  if (!o || o.stage === "done") return show(id, "Тапшырылган заказдын этаптарын өзгөртүүгө болбойт");
  const on = (k: string) => f.get(k) === "on";
  const route = buildRoute({ design: on("design"), approve: on("approve"), print: on("print"), cal: on("cal"), sew: on("sew") });
  const order = STAGES.map((s) => s.key) as Stage[];
  let note = `Менеджер этаптарды өзгөрттү: ${route.filter((s) => WORK[s] || s === "approve").map(stageLabel).join(", ") || "жумуш этабы жок"}`;
  if (!route.includes(o.stage)) {
    const to = route.find((s) => order.indexOf(s) > order.indexOf(o.stage))!;
    note += ` · «${stageLabel(o.stage)}» өчүрүлдү, заказ «${stageLabel(to)}» этабына өттү`;
    if (!(await moveOrder(o, to, note))) return show(id, "Заказ ушул арада жылып кетиптир, азыркы абалын караңыз");
    await sql`UPDATE orders SET route = ${route} WHERE id = ${id}`;
    if (to !== "ready") after(() => notifyStage(id));
  } else {
    await sql`UPDATE orders SET route = ${route} WHERE id = ${id} AND stage = ${o.stage}`;
    await logEvent(id, note);
  }
  revalidatePath("/orders");
  show(id);
}

/** Каалаган этапка түз өткөрүү («Тапшырылды» гана тапшыруу формасы аркылуу). */
export async function jumpTo(id: number, f: FormData) {
  const o = await getOrder(id);
  const to = str(f, "to") as Stage;
  if (!o || o.stage === "done" || to === "done" || to === o.stage || !o.route.includes(to)) return show(id, "Бул этапка өткөрүүгө болбойт");
  if (!(await moveOrder(o, to, `Менеджер «${stageLabel(o.stage)}» этабынан «${stageLabel(to)}» этабына түз өткөрдү`))) {
    return show(id, "Заказ ушул арада жылып кетиптир, азыркы абалын караңыз");
  }
  if (to !== "ready" && to !== "new") after(() => notifyStage(id));
  revalidatePath("/orders");
  show(id);
}

/** Керексиз этапты заказдын жолунан алып салып, кийинкисине өткөрөт (дизайн өткөрүлсө, бекитүү да кошо). */
export async function skipStage(id: number, from: Stage) {
  const o = await getOrder(id);
  if (!o || o.stage !== from || !WORK[from] && from !== "approve") return show(id, "Заказ ушул арада жылып кетиптир, азыркы абалын караңыз");
  const drop: Stage[] = from === "design" || from === "approve" ? ["design", "approve"] : [from];
  const route = o.route.filter((s) => !drop.includes(s));
  const to = route[o.route.slice(0, o.route.indexOf(from)).filter((s) => !drop.includes(s)).length];
  if (!to || to === "done") return show(id);
  if (await moveOrder(o, to, `Менеджер «${stageLabel(from)}» этабын өткөрүп жиберди`)) {
    await sql`UPDATE orders SET route = ${route} WHERE id = ${id}`;
    if (to !== "ready") after(() => notifyStage(id));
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
  const costRaw = str(f, "cost");
  const cost = costRaw === "" ? null : Number(costRaw);
  if (cost != null && !(cost >= 0 && cost < 1e7)) return show(id, "Себестоимостту сан менен жазыңыз");
  const debtDue = str(f, "debt_due");
  const payMethod = PAY_METHODS.find((m) => m.v === str(f, "pay_method"))?.v ?? "cash";
  await ensureSync();
  if (Number.isNaN(sum) || left < 0) return show(id, "Сумманы текшериңиз: калганынан көп болбойт");
  if (left > 0 && (!isDate(debtDue) || debtDue < dayPlus())) return show(id, "Толук төлөнгөн жок: карызды качан төлөй турганын тандаңыз");
  const rows = await sql`
    UPDATE orders SET stage = 'done', done_at = now(), taken_by = NULL, paid = paid + ${sum},
      debt_due = ${left > 0 ? debtDue : null}, pay_method = ${payMethod}, cost = COALESCE(${cost}, cost)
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
  const err = await syncOrder(id);
  show(id, err ? `Тапшырылды, бирок жөнөтүлгөн жок: ${err}` : "");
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

/** ТЗни сактоо (заказ жабылганга чейин каалаган убакта). */
export async function saveTz(id: number, f: FormData) {
  const err = await setTz(id, tzFromForm(f), str(f, "tz_link"), "Менеджер");
  revalidatePath(`/orders/${id}`);
  show(id, err ?? "✅ ТЗ сакталды");
}

/** Тамгага же блокнотко кайра жөнөтүү (ката болсо). */
export async function resync(id: number) {
  const err = await syncOrder(id);
  show(id, err ? `Жөнөтүлгөн жок: ${err}` : "Жөнөтүлдү");
}

/** Карызды Тамгадан/блокноттон кабыл алышат; бул жерде төлөнгөнүн алып келебиз. */
export async function refreshPaid(id: number) {
  const err = await pullPaid(id);
  show(id, err ? `Жаңыртылган жок: ${err}` : "");
}

/** Менеджер кызматкердин акысын жазат же оңдойт. */
export async function managerPay(id: number, f: FormData) {
  const staff = Number(str(f, "staff"));
  const rate = str(f, "rate");
  if (!Number.isSafeInteger(staff) || staff <= 0) return show(id, "Кызматкерди тандаңыз");
  const err = await recordPay(id, staff, Number(str(f, "qty")), rate ? Number(rate) : null, true);
  if (!err) await setShareQty(id, staff, Number(str(f, "qty")));
  show(id, err ?? "");
}
