import crypto from "node:crypto";
import { sql, saveMessage, upsertContact, type Contact } from "./db";
import { adminUrl, escapeHtml, notifyManagers } from "./telegram";
import { sendButtons, sendTemplateFull, sendText } from "./whatsapp";
import { WORK, dueText, nextStage, prevStage, som, stageLabel, type Stage } from "./stages";

export type Staff = { id: number; name: string; role: string; wa_id: string; token: string; active: boolean };
export type Order = {
  id: number; contact_id: number | null; client: string; phone: string; what: string; qty: string;
  route: Stage[]; stage: Stage; taken_by: number | null; taken_name: string | null;
  due: string; total: number; paid: number; debt_due: string | null;
  stage_at: Date; nudges: number;
};
export type OrderEvent = { id: number; kind: string; body: string; created_at: Date };

export const TPL_JOB = "staff_new_job";
export const TPL_READY = "client_order_ready";
export const TPL_ALERT = "order_alert";
export const TPL_LANG = "ky_KG";

export const listOrders = () => sql<Order[]>`
  SELECT o.*, o.due::text AS due, o.debt_due::text AS debt_due, s.name AS taken_name
  FROM orders o LEFT JOIN staff s ON s.id = o.taken_by
  WHERE o.stage <> 'done' OR o.paid < o.total OR o.done_at > now() - interval '14 days'
  ORDER BY o.due, o.id`;

export async function getOrder(id: number): Promise<Order | undefined> {
  if (!Number.isSafeInteger(id)) return undefined;
  const [o] = await sql<Order[]>`
    SELECT o.*, o.due::text AS due, o.debt_due::text AS debt_due, s.name AS taken_name
    FROM orders o LEFT JOIN staff s ON s.id = o.taken_by WHERE o.id = ${id}`;
  return o;
}
export const getEvents = (id: number) =>
  sql<OrderEvent[]>`SELECT * FROM order_events WHERE order_id = ${id} ORDER BY id DESC`;
export const logEvent = (id: number, body: string, kind = "info") =>
  sql`INSERT INTO order_events (order_id, body, kind) VALUES (${id}, ${body}, ${kind})`;

export async function staffByToken(token: string): Promise<Staff | undefined> {
  const [s] = await sql<Staff[]>`SELECT * FROM staff WHERE token = ${token} AND active`;
  return s;
}
export async function staffByPhone(waId: string): Promise<Staff | undefined> {
  const [s] = await sql<Staff[]>`SELECT * FROM staff WHERE wa_id = ${waId} AND active`;
  return s;
}
export const newToken = () => crypto.randomBytes(24).toString("base64url");
export const staffUrl = (s: Staff) => adminUrl(`/w/${s.token}`);

/** 0700 123 456 / +996 700 123456 → 996700123456 */
export function normPhone(raw: string): string {
  const d = raw.replace(/\D/g, "");
  if (d.length === 10 && d.startsWith("0")) return `996${d.slice(1)}`;
  if (d.length === 9) return `996${d}`;
  return d;
}

// ---------- Этаптарды жылдыруу. Ар бири шарттуу UPDATE: эки киши бир убакта басса, бирөө гана өтөт. ----------

/** Этапты которот; абалы өзгөрүп калган болсо false. Кабар жөнөтпөйт — ал үчүн notifyStage. */
export async function moveOrder(o: Order, to: Stage, note: string): Promise<boolean> {
  const rows = await sql`
    UPDATE orders SET stage = ${to}, taken_by = NULL, stage_at = now(), nudges = 0,
      done_at = CASE WHEN ${to} = 'done' THEN now() ELSE NULL END,
      debt_due = CASE WHEN ${to} = 'done' THEN debt_due ELSE NULL END
    WHERE id = ${o.id} AND stage = ${o.stage} RETURNING id`;
  if (!rows.length) return false;
  await logEvent(o.id, note);
  return true;
}

export async function takeOrder(id: number, s: Staff): Promise<string | null> {
  const rows = await sql`UPDATE orders SET taken_by = ${s.id}
    WHERE id = ${id} AND stage = ${s.role} AND taken_by IS NULL RETURNING id`;
  if (rows.length) {
    await logEvent(id, `${s.name} кабыл алды`);
    return null;
  }
  const o = await getOrder(id);
  if (!o) return `№${id} заказ табылган жок`;
  if (o.taken_by === s.id) return null;
  if (o.stage === s.role && o.taken_name) return `№${id} заказды ${o.taken_name} алып койгон`;
  return `№${id} заказ азыр «${stageLabel(o.stage)}» этабында`;
}

export async function finishOrder(id: number, s: Staff): Promise<string | null> {
  const o = await getOrder(id);
  if (!o) return `№${id} заказ табылган жок`;
  if (o.stage !== s.role || o.taken_by !== s.id) return `№${id} заказ сиздин колуңузда эмес`;
  const to = nextStage(o.route, o.stage)!;
  if (!(await moveOrder(o, to, `${WORK[o.stage]} (${s.name})`))) return `№${id} заказ жылып кеткен`;
  await notifyStage(id);
  return null;
}

export async function addNote(id: number, s: Staff, text: string): Promise<string | null> {
  const o = await getOrder(id);
  const body = text.trim().slice(0, 1000);
  if (!o) return `№${id} заказ табылган жок`;
  if (!body) return "Эскертүү бош";
  if (s.role !== "mgr" && !o.route.includes(s.role as Stage)) return `№${id} сиздин заказ эмес`;
  await logEvent(id, `${s.name}: ${body}`, "note");
  await toManagers(o, `📝 №${id} · ${o.client}\n${s.name}: ${body}`);
  return null;
}

export { prevStage };

// ---------- Кабарлар ----------
const windowOpen = async (waId: string) => {
  const [r] = await sql<{ open: boolean }[]>`
    SELECT (last_inbound_at > now() - interval '24 hours') IS TRUE AS open FROM contacts WHERE wa_id = ${waId}`;
  return Boolean(r?.open);
};
const track = (msgId: string, orderId: number, recipient: string) =>
  sql`INSERT INTO order_msgs (wa_message_id, order_id, recipient) VALUES (${msgId}, ${orderId}, ${recipient})
      ON CONFLICT DO NOTHING`;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** short берилсе — шашылыш: Telegram да, ачык терезе да жок болсо, шаблон менен жөнөтүлөт. */
export async function toManagers(o: Order | null, text: string, short?: string) {
  const url = adminUrl(o ? `/orders/${o.id}` : "/orders");
  let sent = await notifyManagers(`${escapeHtml(text)}\n<a href="${url}">${o ? "Заказды ачуу" : "Тактаны ачуу"}</a>`);
  const viaTelegram = sent > 0;
  const list = await sql<Staff[]>`SELECT * FROM staff WHERE role = 'mgr' AND active`;
  for (const m of list) {
    try {
      let msgId = "";
      if (await windowOpen(m.wa_id)) msgId = await sendText(m.wa_id, `${text}\n${url}`);
      else if (o && short && !viaTelegram)
        msgId = await sendTemplateFull(m.wa_id, TPL_ALERT, TPL_LANG, [String(o.id), `${o.client}: ${o.what}, ${o.qty}`, short]);
      if (!msgId) continue;
      sent++;
      if (o) await track(msgId, o.id, m.name);
    } catch (e) {
      console.error("[orders] менеджерге кабар:", errText(e));
    }
  }
  if (!sent && o) await logEvent(o.id, "⚠ Менеджерге кабар кеткен жок («Эскертмелер» бөлүмүнөн Telegram'ды текшериңиз)");
}

export const jobText = (o: Order) => `№${o.id} · ${o.client}\n${o.what}, ${o.qty}\nМөөнөтү: ${dueText(o.due)}`;
export const teamOf = (stage: string) =>
  sql<Staff[]>`SELECT * FROM staff WHERE role = ${stage} AND active ORDER BY id`;

/** Кызматкерге иш жөнүндө кабар, «Кабыл алдым» баскычы менен. */
export async function sendJob(o: Order, s: Staff, head: string) {
  try {
    const msgId = (await windowOpen(s.wa_id))
      ? await sendButtons(s.wa_id, `${head}\n${jobText(o)}\n\n${staffUrl(s)}`, [{ id: `take:${o.id}`, title: "Кабыл алдым" }])
      : await sendTemplateFull(s.wa_id, TPL_JOB, TPL_LANG, [String(o.id), `${o.what}, ${o.qty}`, dueText(o.due)], [
          { type: "quick_reply", value: `take:${o.id}` },
          { type: "url", value: s.token },
        ]);
    await track(msgId, o.id, s.name);
  } catch (e) {
    console.error(`[orders] №${o.id} → ${s.name}:`, errText(e));
    await logEvent(o.id, `⚠ ${s.name}: WhatsApp кабары кеткен жок`);
  }
}

/** Ишти алып койгон кызматкерге мөөнөт жөнүндө эскертме, «бүттү» баскычы менен. */
export async function sendAlert(o: Order, s: Staff, head: string) {
  try {
    const msgId = (await windowOpen(s.wa_id))
      ? await sendButtons(s.wa_id, `${head}\n${jobText(o)}\n\n${staffUrl(s)}`, [{ id: `done:${o.id}`, title: WORK[o.stage] ?? "Бүттү" }])
      : await sendTemplateFull(s.wa_id, TPL_ALERT, TPL_LANG, [String(o.id), `${o.what}, ${o.qty}`, `мөөнөтү ${dueText(o.due)}`]);
    await track(msgId, o.id, s.name);
  } catch (e) {
    console.error(`[orders] №${o.id} → ${s.name}:`, errText(e));
    await logEvent(o.id, `⚠ ${s.name}: мөөнөт эскертмеси кеткен жок`);
  }
}

/** Заказ жаңы этапка келди: ошол этаптын кызматкерлерине (же менеджерге, кардарга) кабар берет. */
export async function notifyStage(id: number) {
  const o = await getOrder(id);
  if (!o) return;
  const job = jobText(o);
  if (o.stage === "approve") return toManagers(o, `🎨 Макет даяр, кардарга көрсөтүңүз\n${job}`);
  if (o.stage === "ready") {
    await toManagers(o, `✅ Заказ даяр\n${job}\n${o.paid < o.total ? `Калганы: ${som(o.total - o.paid)}` : "Толук төлөнгөн"}`);
    return notifyClient(o);
  }
  if (!WORK[o.stage]) return;
  const team = await teamOf(o.stage);
  if (!team.length) await logEvent(o.id, `⚠ «${stageLabel(o.stage)}» этабына кызматкер кошулган эмес, кабар кеткен жок`);
  for (const s of team) await sendJob(o, s, "🆕 Жаңы иш");
}

async function notifyClient(o: Order) {
  const waId = normPhone(o.phone);
  if (!waId) return logEvent(o.id, "⚠ Кардардын номери жок, өзүңүз кабарлаңыз");
  const text = `Саламатсызбы, ${o.client}! №${o.id} заказыңыз даяр, алып кетсеңиз болот. Panurtex`;
  try {
    const msgId = (await windowOpen(waId))
      ? await sendText(waId, text)
      : await sendTemplateFull(waId, TPL_READY, TPL_LANG, [o.client, String(o.id)]);
    await track(msgId, o.id, "Кардар");
    const c: Contact = await upsertContact(waId);
    await saveMessage({ contactId: c.id, direction: "out", sender: "system", body: text, waMessageId: msgId, status: "sent" });
    await logEvent(o.id, "Кардарга «даяр» деп WhatsApp жөнөтүлдү");
  } catch (e) {
    console.error(`[orders] №${o.id} кардарга:`, errText(e));
    await logEvent(o.id, "⚠ Кардарга WhatsApp кеткен жок, чалып коюңуз");
  }
}

/** Meta кийин "failed" деп кайтарса, заказдын тарыхына жазабыз. */
export async function markMsgFailed(waMessageId: string) {
  const [m] = await sql<{ order_id: number; recipient: string }[]>`
    DELETE FROM order_msgs WHERE wa_message_id = ${waMessageId} RETURNING order_id, recipient`;
  if (m) await logEvent(m.order_id, `⚠ ${m.recipient}: WhatsApp кабары жеткен жок`);
}

/**
 * Кызматкердин WhatsApp билдирүүсү. Баскыч басса — кабыл алат/бүтүрөт; биздин кабарга жооп (reply) кылып жазса —
 * заказга эскертүү болот. Башка кадимки сөздөргө тийбейбиз (ээси менен жеке жазышуу болушу мүмкүн).
 */
export async function handleStaffMessage(s: Staff, m: { action?: string; replyTo?: string; text: string }) {
  const btn = /^(take|done):(\d+)$/.exec(m.action ?? "");
  if (btn) {
    const id = Number(btn[2]);
    if (btn[1] === "take") {
      const err = await takeOrder(id, s);
      if (err) await track(await sendText(s.wa_id, err), id, s.name);
      else
        await track(
          await sendButtons(s.wa_id, `№${id} сизде. Бүткөндө баскычты басыңыз.\nЭскертүү жазуу үчүн ушул билдирүүгө жооп бериңиз.`,
            [{ id: `done:${id}`, title: WORK[s.role as Stage] ?? "Бүттү" }]), id, s.name);
    } else {
      const err = await finishOrder(id, s);
      await sendText(s.wa_id, err ?? `✅ №${id}: рахмат, кийинки этапка өттү`);
    }
    return;
  }
  if (!m.replyTo || !m.text.trim()) return;
  const [ref] = await sql<{ order_id: number }[]>`SELECT order_id FROM order_msgs WHERE wa_message_id = ${m.replyTo}`;
  if (!ref) return;
  const err = await addNote(ref.order_id, s, m.text);
  await sendText(s.wa_id, err ?? `📝 №${ref.order_id}: жазылды`);
}
