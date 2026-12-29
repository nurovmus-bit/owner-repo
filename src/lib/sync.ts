import { getSetting, setSetting, sql } from "./db";
import { getOrder, logEvent, type Order } from "./orders";

/**
 * Тамга (заказдар, касса, айлык, склад) жана блокнот бот (желектер) менен байланыш.
 * Желек → блокнотко, калган заказдар → Тамгага. Ачкычтар админкадагы «Жөндөөлөр» барагында сакталат.
 */

export const METHODS = [
  { v: "DTF", t: "DTF печать", route: "dtf" },
  { v: "Сублимация", t: "Сублимация, кездеме", route: "sub" },
  { v: "flag", t: "Желек", route: "flag" },
  { v: "sewing", t: "Тигүү", route: "sew" },
  { v: "design", t: "Дизайн гана (басуусуз)", route: "design" },
] as const;

export const methodLabel = (m: string | null | undefined) => METHODS.find((x) => x.v === m)?.t ?? m ?? "";

export const PAY_METHODS = [
  { v: "cash", t: "Накталай" },
  { v: "transfer", t: "Которуу" },
  { v: "card", t: "Карта" },
] as const;

export type SyncOrder = Order & {
  method: string | null; unit: string | null; n: number | null; price: number | null;
  stock_item_id: string | null; stock_label: string | null; flag_kind: string | null; flag_size: string | null;
  pay_method: string | null; tamga_id: string | null; nb_id: string | null; nb_number: string | null;
  sync_err: string | null; sync_at: Date | null; sent_paid: number; created_at: Date; tamga_status: string | null; tamga_client_id: string | null; cost: string | number | null; odate: string | null; meters?: string | number | null;
};
export type WorkerPay = { id: number; order_id: number; staff_id: number; name: string; qty: number; rate: number | null; sent: boolean; created_at: Date };

let cols: Promise<unknown> | null = null;
/** Мамычалар жана таблицалар жок болсо кошулат (бир жолу). */
export function ensureSync() {
  cols ??= (async () => {
    await sql`ALTER TABLE orders
      ADD COLUMN IF NOT EXISTS method TEXT, ADD COLUMN IF NOT EXISTS unit TEXT, ADD COLUMN IF NOT EXISTS n INT,
      ADD COLUMN IF NOT EXISTS price NUMERIC(12,2), ADD COLUMN IF NOT EXISTS stock_item_id TEXT, ADD COLUMN IF NOT EXISTS stock_label TEXT,
      ADD COLUMN IF NOT EXISTS flag_kind TEXT, ADD COLUMN IF NOT EXISTS flag_size TEXT, ADD COLUMN IF NOT EXISTS pay_method TEXT,
      ADD COLUMN IF NOT EXISTS tamga_id TEXT, ADD COLUMN IF NOT EXISTS nb_id TEXT, ADD COLUMN IF NOT EXISTS nb_number TEXT,
      ADD COLUMN IF NOT EXISTS sync_err TEXT, ADD COLUMN IF NOT EXISTS sync_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS sent_paid INT NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS tamga_status TEXT, ADD COLUMN IF NOT EXISTS tamga_client_id TEXT, ADD COLUMN IF NOT EXISTS cost NUMERIC(12,2), ADD COLUMN IF NOT EXISTS odate DATE, ADD COLUMN IF NOT EXISTS meters NUMERIC(12,2)`;
    await sql`ALTER TABLE contacts ADD COLUMN IF NOT EXISTS pay_claim_at TIMESTAMPTZ`;
    // Бир жолу: сайтта заказы бар, бирок статусу «сүйлөшүүдө» калган кардарлар → «Сатылды»
    if ((await getSetting("migr_won_from_orders_v1")) !== "done") {
      await sql`UPDATE contacts c SET status = 'won' WHERE c.status IN ('new', 'in_progress', 'handoff')
        AND EXISTS (SELECT 1 FROM orders o WHERE o.contact_id = c.id)`;
      await setSetting("migr_won_from_orders_v1", "done");
    }
    await sql`ALTER TABLE staff ADD COLUMN IF NOT EXISTS tamga_worker_id TEXT`;
    await sql`CREATE TABLE IF NOT EXISTS worker_pay (
      id BIGSERIAL PRIMARY KEY,
      order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      staff_id BIGINT NOT NULL REFERENCES staff(id),
      qty INT NOT NULL CHECK (qty > 0),
      rate NUMERIC(12,2),
      sent BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (order_id, staff_id))`;
  })().catch((e) => { cols = null; throw e; });
  return cols;
}

export async function getSyncOrder(id: number): Promise<SyncOrder | undefined> {
  await ensureSync();
  return (await getOrder(id)) as SyncOrder | undefined;
}

// ---------- Ачкычтар ----------

const TAMGA_URL = "https://gettamga.com";
async function cfg() {
  const [tamga, nb, nbUrl] = await Promise.all([getSetting("tamga_token"), getSetting("notebook_token"), getSetting("notebook_url")]);
  return { tamga, nb, nbUrl: nbUrl.replace(/\/+$/, "") };
}
export async function syncReady() {
  const c = await cfg();
  return { tamga: !!c.tamga, notebook: !!(c.nb && c.nbUrl) };
}

type Res = { ok?: boolean; error?: string; [k: string]: unknown };
async function call(base: string, token: string, path: string, body?: unknown): Promise<Res> {
  const r = await fetch(`${base}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
    cache: "no-store",
  });
  const j = (await r.json().catch(() => ({}))) as Res;
  const moved = r.redirected ? ` (дарек ${new URL(r.url).host} дарегине жылдырылды — ачкыч жолдо түшүп калышы мүмкүн)` : "";
  if (!r.ok || j.ok === false) throw new Error(String(j.error ?? `HTTP ${r.status}`).slice(0, 300) + moved);
  return j;
}
async function tamga(path: string, body?: unknown) {
  const { tamga: t } = await cfg();
  if (!t) throw new Error("Тамганын ачкычы коюлган эмес (Жөндөөлөр)");
  return call(TAMGA_URL, t, path, body);
}
async function notebook(path: string, body?: unknown) {
  const { nb, nbUrl } = await cfg();
  if (!nb || !nbUrl) throw new Error("Блокноттун ачкычы же дареги коюлган эмес (Жөндөөлөр)");
  return call(nbUrl, nb, path, body);
}

/** Ачкычтын изи (sha256 башы): ачкычтын өзүн көрсөтпөй салыштыруу үчүн. */
export async function keyPrints() {
  const { createHash } = await import("node:crypto");
  const c = await cfg();
  const p = (v: string) => (v ? `${createHash("sha256").update(v).digest("hex").slice(0, 8)} · ${v.length} белги` : "");
  return { tamga: p(c.tamga), notebook: p(c.nb) };
}

/** Ачкычтарды текшерет: Тамгага жана блокнотко чыныгы суроо жиберет. */
export async function checkConnections(): Promise<{ tamga: string; notebook: string }> {
  cache.clear();
  const c = await cfg();
  const run = async (on: boolean, f: () => Promise<unknown>) => {
    if (!on) return "коюлган эмес";
    try { await f(); return "ok"; } catch (e) { return e instanceof Error ? e.message : "ката"; }
  };
  const [tamgaR, nbR] = await Promise.all([
    run(!!c.tamga, () => tamga("/api/public/workers")),
    run(!!(c.nb && c.nbUrl), () => notebook("/api/public/crm-flag-catalog")),
  ]);
  return { tamga: tamgaR, notebook: nbR };
}

// ---------- Каталогдор (60 секунд эсте сакталат) ----------

const cache = new Map<string, { at: number; v: unknown }>();
async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const c = cache.get(key);
  if (c && Date.now() - c.at < 60_000) return c.v as T;
  const v = await load();
  cache.set(key, { at: Date.now(), v });
  return v;
}
const list = (r: Res, k: string) => (Array.isArray(r[k]) ? r[k] : Array.isArray(r.data) ? r.data : Array.isArray(r.items) ? r.items : []) as Record<string, unknown>[];

export type StockItem = { id: string; name: string; size: string; color: string; qty: number };
export async function stockItems(): Promise<StockItem[]> {
  return cached("stock", async () => list(await tamga("/api/public/stock-items"), "stock_items").map((x) => ({
    id: String(x.id), name: String(x.name ?? ""), size: String(x.size ?? ""), color: String(x.color ?? ""), qty: Number(x.quantity ?? 0),
  })));
}
export type TWorker = { id: string; name: string; rate: number; pay_type: string };
export async function tamgaWorkers(): Promise<TWorker[]> {
  return cached("workers", async () => list(await tamga("/api/public/workers"), "workers")
    .filter((x) => x.active !== false)
    .map((x) => ({ id: String(x.id), name: String(x.name ?? ""), rate: Number(x.rate ?? 0), pay_type: String(x.pay_type ?? "") })));
}
export type FlagKind = { kind: string; kindName: string; size: string; sizeName: string; price: number | null };
export async function flagCatalog(): Promise<FlagKind[]> {
  return cached("flags", async () => list(await notebook("/api/public/crm-flag-catalog"), "kinds").flatMap((k) =>
    (Array.isArray(k.sizes) ? (k.sizes as Record<string, unknown>[]) : [])
      .filter((s) => !s.custom)
      .map((s) => ({
        kind: String(k.code ?? ""), kindName: String(k.name ?? k.code ?? ""),
        size: String(s.code ?? ""), sizeName: String(s.name ?? s.code ?? ""),
        price: s.last_price != null ? Number(s.last_price) : s.standard_price != null ? Number(s.standard_price) : null,
      }))));
}

// ---------- Жөнөтүү ----------

const unitPrice = (o: SyncOrder) => (o.price != null ? Number(o.price) : o.n ? o.total / o.n : o.total);
const qtyOf = (o: SyncOrder) => (o.meters != null ? Number(o.meters) : o.n ?? (parseInt(o.qty, 10) || 1));
const comment = (o: SyncOrder) => [`CRM №${o.id}`, o.method === "design" ? "Дизайн гана" : "", o.what, o.stock_label].filter(Boolean).join(" · ").slice(0, 1000);
const status = (o: SyncOrder) => (o.stage === "done" ? "delivered" : o.stage === "ready" ? "ready" : "in_progress");
const today = (d: Date | null) => (d ?? new Date()).toLocaleDateString("en-CA", { timeZone: "Asia/Bishkek" });

async function saveState(id: number, set: { tamga_id?: string; nb_id?: string; nb_number?: string; sent_paid?: number; err: string | null }) {
  await sql`UPDATE orders SET
      tamga_id = COALESCE(${set.tamga_id ?? null}, tamga_id), nb_id = COALESCE(${set.nb_id ?? null}, nb_id),
      nb_number = COALESCE(${set.nb_number ?? null}, nb_number), sent_paid = COALESCE(${set.sent_paid ?? null}, sent_paid),
      sync_err = ${set.err}, sync_at = now()
    WHERE id = ${id}`;
}

/** Тамгадагы заказды биздин абалга келтирет: ачуу/жаңыртуу, статус, жаңы төлөмдөр, кызматкерлердин акысы. */
async function syncTamga(o: SyncOrder) {
  // DTF пленка: метри белгисиз болсо, печатник жазганча Тамгага жөнөтпөйбүз
  if (o.method === "DTF" && o.unit === "meter" && o.meters == null && !o.n) return;
  const ext = `crm-${o.id}`;
  const warn: string[] = [];
  // Тамгада «Тапшырылды» болгон заказды кайра өзгөртүүгө болбойт: андан кийин төлөм жана акы гана жөнөтүлөт
  const up: Res = o.tamga_status === "delivered" ? {} : await tamga("/api/public/order-intake", {
    action: "upsert_order", id: ext, date: o.odate ? String(o.odate).slice(0, 10) : today(o.created_at),
    ...(o.tamga_client_id ? { client_id: o.tamga_client_id } : { client_name: o.client, client_phone: o.phone || undefined }),
    method: o.method === "design" ? "DTF" : o.method, unit: o.unit ?? "piece", qty: qtyOf(o), price: unitPrice(o), comment: comment(o),
    ...(o.cost != null ? { cost: Number(o.cost) } : {}),
    ...(o.stock_item_id ? { stock_item_id: o.stock_item_id, stock_qty: qtyOf(o) } : {}),
  });
  if (Array.isArray(up.warnings)) warn.push(...up.warnings.map(String));
  const st = status(o);
  if (st !== "in_progress" && o.tamga_status !== st) {
    await tamga("/api/public/order-intake", { action: "set_status", id: ext, status: st });
    await sql`UPDATE orders SET tamga_status = ${st} WHERE id = ${o.id}`;
  }
  let sent = o.sent_paid;
  if (o.paid > sent) {
    // Бир эле төлөм кайра жөнөтүлсө, Тамга экинчисин жазбайт (id ошол эле)
    await tamga("/api/public/order-intake", {
      action: "add_payment", id: ext, payment_id: `${ext}-paid-${o.paid}`, amount: o.paid - sent,
      payment_method: o.pay_method ?? "cash", date: today(null), comment: `CRM №${o.id}`,
    });
    sent = o.paid;
  }
  if (o.method === "DTF") {
    const pays = await sql<(WorkerPay & { tamga_worker_id: string | null })[]>`
      SELECT p.*, s.name, s.tamga_worker_id FROM worker_pay p JOIN staff s ON s.id = p.staff_id
      WHERE p.order_id = ${o.id} AND NOT p.sent`;
    for (const p of pays) {
      if (!p.tamga_worker_id) { warn.push(`${p.name} Тамгадагы кызматкерге байланган эмес`); continue; }
      await tamga("/api/public/order-intake", {
        action: "add_worker_pay", id: ext, accrual_id: `${ext}-w${p.staff_id}`, worker_id: p.tamga_worker_id,
        qty: p.qty, ...(p.rate != null ? { rate: Number(p.rate) } : {}),
      });
      await sql`UPDATE worker_pay SET sent = TRUE WHERE id = ${p.id}`;
    }
  }
  await saveState(o.id, { tamga_id: up.order_id ? String(up.order_id) : undefined, sent_paid: sent, err: warn.length ? `⚠️ ${warn.join("; ")}` : null });
}

/** Желек тапшырылганда гана блокнотко бир жолу кетет; карызды блокноттон кабыл алышат. */
async function syncNotebook(o: SyncOrder) {
  if (o.stage !== "done" || o.nb_id) return;
  const r = await notebook("/api/public/crm-flag-sale", {
    id: `crm-${o.id}`, date: today(null), flag_kind: o.flag_kind, flag_size: o.flag_size,
    quantity: qtyOf(o), unit_price: unitPrice(o), amount: o.total,
    client_name: o.client, client_phone: o.phone || undefined,
    paid_amount: o.paid, payment_method: o.pay_method === "cash" ? "cash" : "cashless", comment: comment(o),
  });
  await saveState(o.id, { nb_id: String(r.sale_id ?? `crm-${o.id}`), nb_number: r.sale_number ? String(r.sale_number) : undefined, sent_paid: o.paid, err: null });
}

/** Заказды тиешелүү жерге жөнөтөт. Ката болсо заказда жазылып калат, «Кайра жөнөтүү» менен кайталанат. */
export async function syncOrder(id: number): Promise<string | null> {
  const o = await getSyncOrder(id);
  if (!o || !o.method) return null; // эски заказдар (ыкмасы жок) жөнөтүлбөйт
  const ready = await syncReady();
  const isFlag = o.method === "flag";
  if (isFlag ? !ready.notebook : !ready.tamga) return null;
  try {
    await (isFlag ? syncNotebook(o) : syncTamga(o));
    return null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await saveState(id, { err: msg.slice(0, 300) });
    await logEvent(id, `${isFlag ? "Блокнотко" : "Тамгага"} жөнөтүлгөн жок: ${msg.slice(0, 200)}`);
    return msg;
  }
}

/** Карыз Тамгадан же блокноттон кабыл алынат; бул жерде ошол жактагы төлөнгөн сумманы алып келебиз. */
export async function pullPaid(id: number): Promise<string | null> {
  const o = await getSyncOrder(id);
  if (!o?.method || o.stage !== "done") return null;
  try {
    const r = o.method === "flag"
      ? await notebook(`/api/public/crm-flag-sale?id=crm-${o.id}`)
      : await tamga(`/api/public/order-intake?id=crm-${o.id}`);
    const paid = Math.round(Number(r.paid_total ?? r.paid ?? NaN));
    if (!Number.isFinite(paid) || paid <= o.paid || paid > o.total) return null;
    await sql`UPDATE orders SET paid = ${paid}, sent_paid = GREATEST(sent_paid, ${paid}),
      debt_due = CASE WHEN ${paid} >= total THEN NULL ELSE debt_due END WHERE id = ${id}`;
    await logEvent(id, `${o.method === "flag" ? "Блокноттон" : "Тамгадан"}: карыз төлөнгөнү жаңыртылды, бардыгы ${paid} сом`, "money");
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

// ---------- Кызматкердин акысы (DTF гана) ----------

export const PAY_ROLES = ["print", "cal"];
export async function payFor(orderId: number) {
  await ensureSync();
  return sql<WorkerPay[]>`SELECT p.*, s.name FROM worker_pay p JOIN staff s ON s.id = p.staff_id WHERE p.order_id = ${orderId} ORDER BY p.id`;
}
/** Печатник же каландрчы өз акысын бир жолу жазат; жөнөтүлгөндөн кийин менеджер гана оңдойт. */
export async function recordPay(orderId: number, staffId: number, qty: number, rate: number | null, byManager = false): Promise<string | null> {
  const o = await getSyncOrder(orderId);
  if (!o || o.method !== "DTF") return "Акы DTF заказдарына гана жазылат";
  if (!Number.isSafeInteger(qty) || qty <= 0 || qty > 100000) return "Санын туура жазыңыз";
  if (rate != null && !(rate >= 0 && rate < 100000)) return "Акыны туура жазыңыз";
  const rows = await sql`
    INSERT INTO worker_pay (order_id, staff_id, qty, rate) VALUES (${orderId}, ${staffId}, ${qty}, ${rate})
    ON CONFLICT (order_id, staff_id) DO UPDATE SET qty = EXCLUDED.qty, rate = EXCLUDED.rate, sent = FALSE
      WHERE ${byManager} RETURNING id`;
  if (!rows.length) return "Акыңыз мурун жазылган. Ката болсо менеджерге айтыңыз";
  await logEvent(orderId, `Акы жазылды: ${qty} даана${rate != null ? ` × ${rate} сом` : ""}`);
  // Тамга жооп бербесе да акы сакталып калат; ката заказда көрүнөт, менеджер «Кайра жөнөтүү» басат
  await syncOrder(orderId);
  return null;
}

/** Каталогду алат; ачылбаса бош тизме жана катанын тексти. */
export async function attempt<T>(load: () => Promise<T>, fallback: T): Promise<[T, string]> {
  try { return [await load(), ""]; } catch (e) { return [fallback, (e instanceof Error ? e.message : String(e)).slice(0, 150)]; }
}

// ---------- Тамганын кардарлары ----------

export type TClient = { id: string; name: string; phone: string };
const digits = (s: string) => s.replace(/\D/g, "");
export async function tamgaClients(q: string): Promise<TClient[]> {
  const r = await tamga(`/api/public/clients?q=${encodeURIComponent(q.slice(0, 60))}&limit=20`);
  return list(r, "clients").map((x) => ({ id: String(x.id), name: String(x.name ?? ""), phone: String(x.phone ?? "") }));
}
/** WhatsApp номери Тамгадагы кардардын номери менен дал келсе, ошол кардар (акыркы 9 сан боюнча). */
export async function tamgaClientByPhone(wa: string): Promise<TClient | null> {
  const tail = digits(wa).slice(-9);
  if (tail.length < 9) return null;
  const found = (await tamgaClients(tail)).filter((c) => digits(c.phone).slice(-9) === tail);
  return found.length === 1 ? found[0] : null;
}
/** 996555364603 → 0555 364 603 */
export const localPhone = (wa: string) => {
  const d = digits(wa);
  return d.length === 12 && d.startsWith("996") ? `0${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}` : d;
};

/** Тамганын формасындагы «Из прошлого заказа» подсказкасы. */
export async function tamgaCostHint(method: string, unit: string): Promise<{ cost: number; date?: string } | null> {
  const r = await tamga(`/api/public/order-intake?cost_hint=1&method=${encodeURIComponent(method)}&unit=${unit}`);
  return r.cost == null ? null : { cost: Number(r.cost), date: r.date ? String(r.date).slice(0, 10) : undefined };
}
