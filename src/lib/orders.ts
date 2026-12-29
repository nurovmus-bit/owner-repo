import crypto from "node:crypto";
import { after } from "next/server";
import { sql, saveMessage, upsertContact, type Contact } from "./db";
import { adminUrl, escapeHtml, notifyManagers } from "./telegram";
import { attachFile, designsOf, filesFor, orderFiles, staffMayAdd, tempUrl, type FileKind, type OrderFile } from "./files";
import { sendButtons, sendMedia, sendTemplateFull, sendText } from "./whatsapp";
import { tzText, type Tz } from "./tz";
import { WORK, dueText, nextStage, prevStage, som, stageLabel, type Stage } from "./stages";

export type Staff = { id: number; name: string; role: string; wa_id: string; token: string; active: boolean };
export type Order = {
  id: number; contact_id: number | null; client: string; phone: string; what: string; qty: string;
  route: Stage[]; stage: Stage; taken_by: number | null; taken_name: string | null;
  due: string; total: number; paid: number; debt_due: string | null;
  stage_at: Date; nudges: number;
  ver: number; sent_ver: number; sent_at: Date | null; ok_ver: number; fix_at: Date | null;
  print_link?: string | null; tz?: Tz | null; presser_id?: number | null; pressing?: boolean;
};
export type Usage = { id: number; who: string; result: string | null; sizes: string | null; film: number | null; paper: number | null; fabric: number | null; waste: number | null; reason: string | null; created_at: Date };
export type OrderEvent = { id: number; kind: string; body: string; created_at: Date };

export const TPL_JOB = "staff_new_job";
export const TPL_READY = "client_order_ready";
export const TPL_ALERT = "order_alert";
export const TPL_DESIGN = "client_design_ready";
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
  // Дизайнга кайтса, жаңы макет кийинки вариант болот; бекитүүдөн алдыга өтсө — азыркы вариант бекитилди
  const rows = await sql`
    UPDATE orders SET stage = ${to}, taken_by = NULL, stage_at = now(), nudges = 0,
      ver = ver + CASE WHEN ${to} = 'design' AND EXISTS (
        SELECT 1 FROM order_files x WHERE x.order_id = orders.id AND x.kind = 'design' AND x.ver = orders.ver) THEN 1 ELSE 0 END,
      ok_ver = CASE WHEN ${o.stage === "approve" && to !== "design"} THEN ver ELSE ok_ver END,
      fix_at = NULL,
      done_at = CASE WHEN ${to} = 'done' THEN now() ELSE NULL END,
      debt_due = CASE WHEN ${to} = 'done' THEN debt_due ELSE NULL END
    WHERE id = ${o.id} AND stage = ${o.stage} AND ver = ${o.ver} RETURNING id`;
  if (!rows.length) return false;
  await logEvent(o.id, note);
  // «Тапшырууга даяр» болгондо Тамгада да «Даяр» болот
  if (to === "ready") after(() => import("./sync").then((m) => m.syncOrder(o.id)));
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

/**
 * Кызматкер ишин бүтүрдү. Печатник кеткен кагазды/пленканы сөзсүз жазат (DTFте ким жабыштырганын да тандайт);
 * каландрчы печатниктин кагазы жеттиби, жетпедиби же брак болдубу — белгилейт; жетпесе/брак болсо заказ печатникке кайтат.
 */
export async function finishOrder(id: number, s: Staff, f?: FormData): Promise<string | null> {
  const o = await getOrder(id);
  if (!o) return `№${id} заказ табылган жок`;
  if (o.stage !== s.role || (o.taken_by !== s.id && !(s.role === "cal" && o.taken_by))) return `№${id} заказ сиздин колуңузда эмес`;
  await ensurePrintLink();
  const method = (o as Order & { method?: string | null }).method;
  let to = nextStage(o.route, o.stage)!;
  let note = `${WORK[o.stage]} (${s.name})`;
  let head: string | undefined;
  const shares: number[] = [];
  let filmOnly = false;
  let check: { result: string; waste: number | null; sizes: string | null } | null = null;
  if (s.role === "print" || s.role === "cal") {
    if (!f) return `№${id}: ${s.role === "print" ? "кеткен кагазды же пленканы" : "кагаз жеттиби, жоксубу"} барагыңыздан жазыңыз: ${staffUrl(s)}`;
  }
  if (s.role === "print") {
    const dtf = method === "DTF";
    if (meters(f!.get(dtf ? "use_film" : "use_paper")) == null) return dtf ? "Кеткен DTF пленканы жазыңыз (канча метр)" : "Кеткен кагазды жазыңыз (канча метр)";
    const filmOrder = dtf && (o as Order & { unit?: string | null }).unit === "meter";
    if (dtf) {
      filmOnly = filmOrder || f!.get("film_only") === "1";
      if (!filmOnly) {
        const cals = await sql<{ id: number }[]>`SELECT id FROM staff WHERE role = 'cal' AND active`;
        for (const id of [s.id, ...cals.map((c) => c.id)]) if (f!.get(`pr_${id}`) === "1") shares.push(id);
        if (!shares.length) return "Футболкага ким жабыштырганын белгилеңиз (же «Жабыштырылбайт, пленка бойдон» деп белгилеңиз)";
      }
      // DTF каландрчыларга барбайт: басып бүткөндөн кийин түз кийинки этапка
      if (to === "cal") to = nextStage(o.route, "cal")!;
    }
  }
  if (s.role === "cal") {
    const result = String(f!.get("check") ?? "");
    if (!["ok", "short", "waste"].includes(result)) return "Кагаз жеттиби, жетпей калдыбы же брак болдубу — белгилеңиз";
    const waste = meters(f!.get("chk_m"));
    const sizes = String(f!.get("chk_sizes") ?? "").trim().slice(0, 300) || null;
    if (result !== "ok" && waste == null && !sizes) return "Канча метр же кайсы размерлер кайра басылышы керек — жазыңыз";
    check = { result, waste, sizes };
    if (result !== "ok") {
      to = "print";
      const what = [waste != null && `${waste} м`, sizes].filter(Boolean).join(", ");
      note = `${s.name}: ${result === "short" ? "кагаз жетпей калды" : "брак болду"} (${what}) — кайра печатка кайтты`;
      head = `🔁 Кайра басуу керек: ${result === "short" ? "кагаз жетпей калды" : "брак"} — ${what}`;
    }
  }
  if (shares.length) {
    // Жабыштыргандар өз санын жазганча заказ печатта «жабыштырылып жатат» болуп турат
    const rows = await sql`UPDATE orders SET pressing = TRUE, film_only = FALSE, presser_id = ${shares[0]} WHERE id = ${id} AND stage = 'print' AND NOT pressing RETURNING id`;
    if (!rows.length) return `№${id} заказ жылып кеткен`;
    await addUsage(id, s.name, s.id, f!);
    for (const sid of shares) await sql`INSERT INTO press_share (order_id, staff_id) VALUES (${id}, ${sid}) ON CONFLICT DO NOTHING`;
    const people = await sql<Staff[]>`SELECT * FROM staff WHERE id = ANY(${shares}::bigint[])`;
    await logEvent(id, `${WORK.print} (${s.name}). Жабыштырат: ${people.map((x) => x.name).join(", ")} — ар ким өз санын жазат`);
    for (const x of people) if (x.id !== s.id) {
      try { await track(await sendText(x.wa_id, `🧷 №${id} · ${o.client}: футболкага жабыштыруу. Канча даана жабыштырганыңызды жазыңыз:\n${staffUrl(x)}`), id, x.name); }
      catch (e) { console.error(`[orders] №${id} → ${x.name}:`, errText(e)); }
    }
    return null;
  }
  // DTF пленка метр менен: печатник жазган метр заказдын саны болот, сумма кайра эсептелет
  let filmMsg = "";
  if (s.role === "print" && method === "DTF" && (o as Order & { unit?: string | null }).unit === "meter") {
    const m = meters(f!.get("use_film"))!;
    const price = Number((o as Order & { price?: string | number | null }).price ?? 0);
    const calc = Math.round(m * price);
    const total = Math.max(calc, o.paid);
    await sql`UPDATE orders SET meters = ${m}, qty = ${`${m} м`}, total = ${total} WHERE id = ${id}`;
    await logEvent(id, `Печатник жазды: ${m} м пленка → сумма ${som(calc)}`, "money");
    filmMsg = `🎞 №${id} · ${o.client}: ${m} м пленка басылды.\nКардардан: ${som(calc)} (${m} × ${price} сом)` +
      (o.paid > calc ? `\n⚠️ Төлөнгөнү (${som(o.paid)}) сумманан көп — ашыгын кайтаруу керек` : o.paid ? `\nТөлөнгөнү: ${som(o.paid)}, калганы: ${som(calc - o.paid)}` : "");
  }
  if (!(await moveOrder(o, to, note))) return `№${id} заказ жылып кеткен`;
  if (filmMsg) await toManagers(o, filmMsg);
  if (s.role === "print") {
    await addUsage(id, s.name, s.id, f!);
    if (filmOnly) {
      await sql`UPDATE orders SET film_only = TRUE WHERE id = ${id}`;
      await logEvent(id, "Жабыштырылбайт: кардар пленка бойдон алат");
    }
  }
  if (check) {
    await sql`INSERT INTO material_use (order_id, staff_id, who, waste, result, sizes)
      VALUES (${id}, ${s.id}, ${s.name}, ${check.waste}, ${check.result}, ${check.sizes})`;
    if (check.result !== "ok") await toManagers(o, `🔁 №${id} · ${o.client}\n${note}`);
  }
  await notifyStage(id, head);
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

export const jobText = (o: Order, role?: string) =>
  `№${o.id} · ${o.client}\n${o.what}, ${o.qty}\nМөөнөтү: ${dueText(o.due)}${(t => (t ? `\n${t}` : ""))(tzText(o.tz, role === "cal" ? null : o.print_link))}`;

let linkCol: Promise<unknown> | null = null;
/** Печать файлы кайда сакталганы (шилтеме же папканын жолу). Мамыча жок болсо кошулат. */
export function ensurePrintLink() {
  linkCol ??= (async () => {
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS print_link TEXT, ADD COLUMN IF NOT EXISTS tz JSONB`;
    await sql`CREATE TABLE IF NOT EXISTS material_use (
      id BIGSERIAL PRIMARY KEY,
      order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      staff_id BIGINT REFERENCES staff(id) ON DELETE SET NULL,
      who TEXT NOT NULL,
      film NUMERIC(10,2), paper NUMERIC(10,2), fabric NUMERIC(10,2), waste NUMERIC(10,2), reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
    await sql`ALTER TABLE material_use ADD COLUMN IF NOT EXISTS result TEXT, ADD COLUMN IF NOT EXISTS sizes TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS presser_id BIGINT, ADD COLUMN IF NOT EXISTS meters NUMERIC(12,2), ADD COLUMN IF NOT EXISTS film_only BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`CREATE TABLE IF NOT EXISTS press_share (
      order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      staff_id BIGINT NOT NULL REFERENCES staff(id),
      qty INT CHECK (qty > 0),
      PRIMARY KEY (order_id, staff_id))`;
    await sql`ALTER TABLE press_share ALTER COLUMN qty DROP NOT NULL`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS pressing BOOLEAN NOT NULL DEFAULT FALSE`;
    await sql`CREATE INDEX IF NOT EXISTS material_use_order_idx ON material_use(order_id)`;
  })().catch((e) => { linkCol = null; throw e; });
  return linkCol;
}

/** Менеджер ТЗни сактайт; шилтеме print_link мамычасында калат (дизайнер да ошону коёт). */
export async function setTz(id: number, tz: Tz, link: string, by: string): Promise<string | null> {
  await ensurePrintLink();
  const v = link.trim().slice(0, 1000);
  const [o] = await sql<{ id: number }[]>`UPDATE orders SET tz = ${JSON.stringify(tz)}::jsonb, print_link = ${v || null} WHERE id = ${id} RETURNING id`;
  if (!o) return `№${id} заказ табылган жок`;
  await logEvent(id, `${by}: ТЗ сакталды`);
  return null;
}

const meters = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").replace(",", ".").trim());
  return Number.isFinite(n) && n > 0 && n < 100000 ? Math.round(n * 100) / 100 : null;
};
/** Кеткен материал (маалымат үчүн гана; Тамгага/блокнотко кетпейт). Бош болсо эч нерсе жазылбайт. */
export async function addUsage(id: number, who: string, staffId: number | null, f: FormData): Promise<string | null> {
  await ensurePrintLink();
  const [film, paper, fabric, waste] = ["use_film", "use_paper", "use_fabric", "use_waste"].map((k) => meters(f.get(k)));
  const reason = String(f.get("use_reason") ?? "").trim().slice(0, 300) || null;
  if (film == null && paper == null && fabric == null && waste == null) return null;
  await sql`INSERT INTO material_use (order_id, staff_id, who, film, paper, fabric, waste, reason)
    VALUES (${id}, ${staffId}, ${who}, ${film}, ${paper}, ${fabric}, ${waste}, ${reason})`;
  const parts = [film != null && `пленка ${film} м`, paper != null && `кагаз ${paper} м`, fabric != null && `кездеме ${fabric} м`, waste != null && `брак ${waste} м${reason ? ` (${reason})` : ""}`].filter(Boolean);
  await logEvent(id, `${who}: кеткен материал — ${parts.join(", ")}`);
  return null;
}
/** Кыскача: «пленка 2.4 м · кагаз 3 м» жана каландрдын белгилери. */
export function usageSummary(list: Usage[]) {
  const sum = (k: "film" | "paper" | "fabric" | "waste") => Math.round(list.filter((u) => !u.result).reduce((s, u) => s + (u[k] ?? 0), 0) * 100) / 100;
  const used = ([["film", "DTF пленка"], ["paper", "кагаз"], ["fabric", "кездеме"], ["waste", "печатниктин брагы"]] as const)
    .filter(([k]) => sum(k) > 0).map(([k, t]) => `${t} ${sum(k)} м`).join(" · ");
  const checks = list.filter((u) => u.result).map((u) =>
    `${u.who}: ${u.result === "ok" ? "✅ жетти" : `${u.result === "short" ? "⚠️ жетпей калды" : "❌ брак"} (${[u.waste != null && `${u.waste} м`, u.sizes].filter(Boolean).join(", ")})`}`);
  return { used, checks };
}
/** Жабыштырган адам өз санын жазды (же менеджер жазды). Баары жазганда заказ кийинки этапка өтөт. */
export async function setShareQty(id: number, staffId: number, qty: number) {
  await ensurePrintLink();
  await sql`UPDATE press_share SET qty = ${qty} WHERE order_id = ${id} AND staff_id = ${staffId}`;
  const o = await getOrder(id);
  if (!o?.pressing || o.stage !== "print") return;
  const list = await sharesFor(id);
  if (list.some((x) => x.qty == null)) return;
  const [r] = await sql<{ id: number }[]>`UPDATE orders SET pressing = FALSE WHERE id = ${id} AND pressing RETURNING id`;
  if (!r) return;
  let to = nextStage(o.route, "print")!;
  if (to === "cal") to = nextStage(o.route, "cal")!;
  const total = list.reduce((a, x) => a + (x.qty ?? 0), 0);
  if (!(await moveOrder(o, to, `Жабыштырылды: ${list.map((x) => `${x.name} — ${x.qty}`).join(", ")} (бардыгы ${total})`))) return;
  const n = (o as Order & { n?: number | null }).n;
  if (n && total !== n) await toManagers(o, `⚠️ №${id} · ${o.client}: заказ ${n} даана, жабыштырылганы ${total} даана. Текшериңиз`);
  await notifyStage(id);
}
export const sharesFor = async (id: number) => {
  await ensurePrintLink();
  return sql<{ staff_id: number; name: string; qty: number | null }[]>`SELECT p.staff_id, s.name, p.qty FROM press_share p JOIN staff s ON s.id = p.staff_id WHERE p.order_id = ${id} ORDER BY s.name`;
};
export const usageFor = async (id: number) => {
  await ensurePrintLink();
  return sql<Usage[]>`SELECT id, who, result, sizes, film::float8 AS film, paper::float8 AS paper, fabric::float8 AS fabric, waste::float8 AS waste, reason, created_at
    FROM material_use WHERE order_id = ${id} ORDER BY id`;
};
export async function setPrintLink(id: number, link: string, by: string): Promise<string | null> {
  await ensurePrintLink();
  const v = link.trim().slice(0, 1000);
  const [o] = await sql<{ id: number }[]>`UPDATE orders SET print_link = ${v || null} WHERE id = ${id} RETURNING id`;
  if (!o) return `№${id} заказ табылган жок`;
  await logEvent(id, v ? `${by}: печать файлынын шилтемеси коюлду` : `${by}: печать файлынын шилтемеси өчүрүлдү`);
  return null;
}
export const teamOf = (stage: string) =>
  sql<Staff[]>`SELECT * FROM staff WHERE role = ${stage} AND active ORDER BY id`;

/** Кызматкерге иш жөнүндө кабар, «Кабыл алдым» баскычы менен. */
export async function sendJob(o: Order, s: Staff, head: string) {
  try {
    const n = filesFor(s.role, o, await orderFiles(o.id)).length;
    const files = n ? `\n📎 Файлдар: ${n}. «Кабыл алдым» бассаңыз, ушул жерге келет.` : "";
    const msgId = (await windowOpen(s.wa_id))
      ? await sendButtons(s.wa_id, `${head}\n${jobText(o, s.role)}${files}\n\n${staffUrl(s)}`, [{ id: `take:${o.id}`, title: "Кабыл алдым" }])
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
      ? await sendButtons(s.wa_id, `${head}\n${jobText(o, s.role)}\n\n${staffUrl(s)}`, [{ id: `done:${o.id}`, title: WORK[o.stage] ?? "Бүттү" }])
      : await sendTemplateFull(s.wa_id, TPL_ALERT, TPL_LANG, [String(o.id), `${o.what}, ${o.qty}`, `мөөнөтү ${dueText(o.due)}`]);
    await track(msgId, o.id, s.name);
  } catch (e) {
    console.error(`[orders] №${o.id} → ${s.name}:`, errText(e));
    await logEvent(o.id, `⚠ ${s.name}: мөөнөт эскертмеси кеткен жок`);
  }
}

/** Заказ жаңы этапка келди: ошол этаптын кызматкерлерине (же менеджерге, кардарга) кабар берет. */
export async function notifyStage(id: number, head = "🆕 Жаңы иш") {
  const o = await getOrder(id);
  if (!o) return;
  const job = jobText(o);
  if (o.stage === "approve") {
    const has = designsOf(await orderFiles(id), o.ver).length;
    return toManagers(o, has ? `🎨 Макет даяр (${o.ver}-вариант). Карап, кардарга жөнөтүңүз\n${job}` : `🎨 Дизайн бүттү, бирок макет жүктөлгөн эмес\n${job}`);
  }
  if (o.stage === "ready") {
    await toManagers(o, `✅ Заказ даяр\n${job}\n${o.paid < o.total ? `Калганы: ${som(o.total - o.paid)}` : "Толук төлөнгөн"}`);
    return notifyClient(o);
  }
  if (!WORK[o.stage]) return;
  const team = await teamOf(o.stage);
  if (!team.length) await logEvent(o.id, `⚠ «${stageLabel(o.stage)}» этабына кызматкер кошулган эмес, кабар кеткен жок`);
  for (const s of team) await sendJob(o, s, head);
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
export async function handleStaffMessage(s: Staff, m: { action?: string; replyTo?: string; text: string; fileId?: number }) {
  const btn = /^(take|done):(\d+)$/.exec(m.action ?? "");
  if (btn) {
    const id = Number(btn[2]);
    if (btn[1] === "take") {
      const err = await takeOrder(id, s);
      if (err) await track(await sendText(s.wa_id, err), id, s.name);
      else {
        await sendJobFiles(id, s);
        await track(
          await sendButtons(s.wa_id, `№${id} сизде.${s.role === "design" ? " Макетти ушул билдирүүгө жооп кылып жибериңиз." : ""} Бүткөндө баскычты басыңыз.\nЭскертүү жазуу үчүн ушул билдирүүгө жооп бериңиз.`,
            [{ id: `done:${id}`, title: WORK[s.role as Stage] ?? "Бүттү" }]), id, s.name);
      }
    } else {
      const err = await finishOrder(id, s);
      await sendText(s.wa_id, err ?? `✅ №${id}: рахмат, кийинки этапка өттү`);
    }
    return;
  }
  const pick = /^file:(\d+):(\d+)$/.exec(m.action ?? "");
  if (pick) return addStaffFile(Number(pick[1]), s, Number(pick[2]));
  const [ref] = m.replyTo
    ? await sql<{ order_id: number }[]>`SELECT order_id FROM order_msgs WHERE wa_message_id = ${m.replyTo}` : [];
  if (m.fileId && ref) {
    if (m.text.trim()) await addNote(ref.order_id, s, m.text);
    return addStaffFile(ref.order_id, s, m.fileId);
  }
  if (m.fileId && s.role === "design") {
    // Дизайнер жооп (reply) кылбай жиберди: кайсы заказ экенин сурайбыз
    const own = await sql<{ id: number }[]>`SELECT id FROM orders WHERE stage = 'design' AND taken_by = ${s.id} ORDER BY due LIMIT 3`;
    if (own.length)
      await sendButtons(s.wa_id, "Бул кайсы заказдын макети?", own.map((o) => ({ id: `file:${o.id}:${m.fileId}`, title: `№${o.id}` })));
    return;
  }
  if (!ref || !m.text.trim()) return;
  const err = await addNote(ref.order_id, s, m.text);
  await sendText(s.wa_id, err ?? `📝 №${ref.order_id}: жазылды`);
}

/** Иш алганда файлдарын WhatsApp'ка жиберет. Дизайнерден башкасына документ катары: сапаты кысылбайт. */
async function sendJobFiles(id: number, s: Staff) {
  const o = await getOrder(id);
  if (!o) return;
  try {
    const files = filesFor(s.role, o, await orderFiles(id));
    for (const f of files.slice(0, 10)) await track(await sendFile(s.wa_id, f, "", s.role !== "design"), id, s.name);
    if (files.length > 10) await sendText(s.wa_id, `Дагы ${files.length - 10} файл барагыңызда: ${staffUrl(s)}`);
  } catch (e) {
    console.error(`[orders] №${id} файлдары → ${s.name}:`, errText(e));
    await sendText(s.wa_id, `Файлдар жиберилген жок, барагыңыздан ачыңыз: ${staffUrl(s)}`);
  }
}
const fileName = (f: OrderFile) => f.name || `panurtex-${f.id}${/\.\w+$/.exec(f.path)?.[0] ?? ""}`;
const sendFile = async (to: string, f: OrderFile, caption = "", asDoc = false) =>
  sendMedia(to, { url: await tempUrl(f.path), mime: f.mime, size: f.size, name: fileName(f) }, caption, asDoc);

const KIND_NOTE: Record<FileKind, string> = {
  ref: "кардардын сүрөтүн кошту", design: "макет жүктөдү", print: "печать файлын жүктөдү", work: "сүрөт жиберди",
};
/** Файлды тиркеп, тарыхка жазат. Вариантын кайтарат. */
export async function addOrderFile(orderId: number, fileId: number, kind: FileKind, by: string) {
  const ver = await attachFile(orderId, fileId, kind, by);
  await logEvent(orderId, `${by}: ${KIND_NOTE[kind]}${ver ? ` (${ver}-вариант)` : ""}`);
  return ver;
}

/** Кызматкер WhatsApp'тан файл жиберди: дизайнерден — макет же печать файлы, калгандардан — менеджерге сүрөт. */
async function addStaffFile(orderId: number, s: Staff, fileId: number) {
  const o = await getOrder(orderId);
  const [f] = await sql<{ mime: string }[]>`SELECT mime FROM files WHERE id = ${fileId}`;
  if (!o || !f) return;
  if (s.role !== "design") {
    await addOrderFile(orderId, fileId, "work", s.name);
    await toManagers(o, `🖼 №${orderId} · ${o.client}\n${s.name} сүрөт жиберди`);
    await sendText(s.wa_id, `🖼 №${orderId}: менеджерге жетти`);
    return;
  }
  const visual = f.mime.startsWith("image/") || f.mime === "application/pdf";
  if (!visual) {
    await sendText(s.wa_id, `№${orderId}: печать файлын жибербеңиз. Файлды папкага сактап, анын шилтемесин өз барагыңызга жазыңыз: ${staffUrl(s)}`);
    return;
  }
  const kind: FileKind = "design";
  if (!staffMayAdd(o, s, kind)) {
    await sendText(s.wa_id, `№${orderId} азыр «${stageLabel(o.stage)}» этабында, макет кошулган жок. Менеджерге айтыңыз.`);
    return;
  }
  const ver = await addOrderFile(orderId, fileId, kind, s.name);
  const text = kind === "design" ? `🎨 №${orderId}: макет сакталды (${ver}-вариант)` : `🖨 №${orderId}: печать файлы сакталды`;
  await track(o.stage === "design"
    ? await sendButtons(s.wa_id, `${text}. Баарын жиберип бүтсөңүз, баскычты басыңыз.`, [{ id: `done:${orderId}`, title: WORK.design! }])
    : await sendText(s.wa_id, text), orderId, s.name);
}

// ---------- Макетти кардар менен бекитүү ----------
const clientWa = async (o: Order) => {
  if (o.phone) return normPhone(o.phone);
  const [c] = await sql<{ wa_id: string }[]>`SELECT wa_id FROM contacts WHERE id = ${o.contact_id}`;
  return c?.wa_id ?? "";
};
/** Боттун кардарга айткан сөзү чатта көрүнсүн жана AI кийин аны эске алсын. */
async function sayToClient(waId: string, body: string, send: () => Promise<string>, orderId: number) {
  const msgId = await send();
  await track(msgId, orderId, "Кардар");
  const c = await upsertContact(waId);
  await saveMessage({ contactId: c.id, direction: "out", sender: "ai", body, waMessageId: msgId, status: "sent" });
}

/** Менеджер «Кардарга жөнөтүү» басты. Менеджерге көрсөтүлө турган жыйынтыкты кайтарат. */
export async function sendDesign(id: number): Promise<string> {
  const o = await getOrder(id);
  if (!o || o.stage !== "approve") return "Заказ ушул арада жылып кетиптир, азыркы абалын караңыз";
  if (!designsOf(await orderFiles(id), o.ver).length) return "Адегенде макетти жүктөңүз";
  const wa = await clientWa(o);
  if (!wa) return "Кардардын WhatsApp номери жок";
  try {
    if (await windowOpen(wa)) {
      await deliverDesign(o, wa);
      return "✅ Макет кардарга кетти, жообу келгенде кабар берем";
    }
    await sayToClient(wa, `№${id} заказыңыздын макети даяр. Көрүү үчүн баскычты басыңыз.`,
      () => sendTemplateFull(wa, TPL_DESIGN, TPL_LANG, [o.client, String(id)], [{ type: "quick_reply", value: `show:${id}:${o.ver}` }]), id);
    await logEvent(id, `Кардарга «макет даяр» деген кабар кетти (${o.ver}-вариант)`);
    return "✅ Кардар 24 сааттан бери жаза элек, ошондуктан «Макетти көрүү» баскычы бар кабар кетти. Басса, макет өзү барат";
  } catch (e) {
    console.error(`[orders] №${id} макет:`, errText(e));
    await logEvent(id, "⚠ Макет кардарга кеткен жок");
    return "⚠ Макет кеткен жок. «Кызматкерлер» бөлүмүнөн шаблондор бекитилгенин текшериңиз же кайра басып көрүңүз";
  }
}

async function deliverDesign(o: Order, wa: string) {
  for (const f of designsOf(await orderFiles(o.id), o.ver)) await track(await sendFile(wa, f), o.id, "Кардар");
  const body = `№${o.id} заказыңыздын макети (${o.ver}-вариант). Туура болсо «Макбул», өзгөртүү керек болсо «Оңдоо керек» баскычын басыңыз.`;
  await sayToClient(wa, body, () => sendButtons(wa, body, [
    { id: `ok:${o.id}:${o.ver}`, title: "Макбул" }, { id: `fix:${o.id}:${o.ver}`, title: "Оңдоо керек" },
  ]), o.id);
  await sql`UPDATE orders SET sent_ver = ${o.ver}, sent_at = now(), fix_at = NULL WHERE id = ${o.id} AND ver = ${o.ver}`;
  await logEvent(o.id, `Макет кардарга жөнөтүлдү (${o.ver}-вариант)`);
}

/** Кардар макеттин баскычын басты. Башка баскыч болсо false. */
export async function handleClientAction(c: Contact, action: string): Promise<boolean> {
  const m = /^(ok|fix|show):(\d+):(\d+)$/.exec(action);
  if (!m) return false;
  const o = await getOrder(Number(m[2]));
  if (!o || (o.contact_id !== c.id && normPhone(o.phone) !== c.wa_id)) return true;
  const ver = Number(m[3]);
  const say = (t: string) => sayToClient(c.wa_id, t, () => sendText(c.wa_id, t), o.id);
  const done = `№${o.id} макети бекитилди, рахмат! Ишти баштадык, даяр болгондо кабар беребиз.`;
  if (o.ok_ver === ver && o.stage !== "approve" && o.stage !== "design") {
    if (m[1] === "fix") await toManagers(o, `❗ №${o.id} · ${o.client}\nКардар бекитилген макетти оңдотууну сурап жатат. Азыр: ${stageLabel(o.stage)}`,
      "Кардар бекитилген макетти оңдотууну сурады");
    await say(m[1] === "fix" ? "Бул макет бекитилип, ишке кеткен. Менеджерге билдирдим, өзү байланышат." : done);
    return true;
  }
  if (o.stage !== "approve" || o.ver !== ver) {
    await say(`№${o.id}: макет азыр жаңыртылып жатат, даяр болгондо жаңысын жиберебиз.`);
    return true;
  }
  if (m[1] === "show") await deliverDesign(o, c.wa_id);
  else if (m[1] === "ok") {
    if (!(await moveOrder(o, nextStage(o.route, "approve")!, `✅ Кардар макетти WhatsApp'тан бекитти (${ver}-вариант)`))) return true;
    await say(done);
    await toManagers(o, `✅ №${o.id} · ${o.client}\nКардар макетти бекитти (${ver}-вариант)`);
    await notifyStage(o.id);
  } else {
    await sql`UPDATE orders SET fix_at = now() WHERE id = ${o.id} AND stage = 'approve'`;
    await logEvent(o.id, `Кардар «Оңдоо керек» басты (${ver}-вариант)`);
    await say("Эмнени өзгөртүү керек? Ушул жерге жазыңыз, сүрөт же үн билдирүү жиберсеңиз да болот.");
    await toManagers(o, `✏️ №${o.id} · ${o.client}\nКардар макетти оңдотууну сурады, эмнени экенин жазып жатат`);
  }
  return true;
}

/** Кардардын кадимки билдирүүсү макетке тиешелүү болсо, дизайнерге же менеджерге жеткирет. true — AI жооп бербейт. */
export async function clientSays(c: Contact, text: string, fileId?: number): Promise<boolean> {
  const [r] = await sql<{ id: number; fix: boolean }[]>`
    SELECT id, fix_at IS NOT NULL AS fix FROM orders
    WHERE (contact_id = ${c.id} OR phone = ${c.wa_id})
      AND ((stage = 'approve' AND (fix_at > now() - interval '3 days' OR sent_ver = ver))
        OR (stage = 'design' AND fix_at > now() - interval '10 minutes'))
    ORDER BY fix_at DESC NULLS LAST, sent_at DESC NULLS LAST LIMIT 1`;
  const o = r && (await getOrder(r.id));
  if (!o) return false;
  if (!r.fix) {
    await toManagers(o, `💬 №${o.id} · ${o.client}\nМакетке баскыч баспай, сөз менен жооп берди:\n${text.slice(0, 500)}`);
    return false;
  }
  if (fileId) await attachFile(o.id, fileId, "ref", "Кардар");
  await logEvent(o.id, `Кардар: ${text.slice(0, 1000)}`, "note");
  if (o.stage === "approve" && (await moveOrder(o, "design", "Кардар макетти оңдотууну сурады"))) {
    // Кардар дагы кошумчалап жазышы мүмкүн: 10 мүнөт ичиндегиси да ушул заказга түшөт
    await sql`UPDATE orders SET fix_at = now() WHERE id = ${o.id} AND stage = 'design'`;
    const t = "Рахмат, дизайнерге өткөрдүм. Жаңы макет даяр болгондо жиберебиз.";
    await sayToClient(c.wa_id, t, () => sendText(c.wa_id, t), o.id);
    await notifyStage(o.id, `✏️ Кардар оңдоону сурады: ${text.slice(0, 300)}`);
    return true;
  }
  for (const s of await teamOf("design"))
    if (await windowOpen(s.wa_id)) await track(await sendText(s.wa_id, `✏️ №${o.id}, кардар кошумчалады: ${text.slice(0, 500)}`), o.id, s.name);
  return false;
}
