import { Pool, types } from "pg";
import { attachDatabasePool } from "@vercel/functions";

// BIGINT (id) маанилерин string эмес, number катары кайтаруу
types.setTypeParser(20, (v) => Number(v));

const globalForDb = globalThis as unknown as { pool?: Pool };

/** Neon'дун pooled (-pooler) подключениеси: Vercel Functions үчүн сунушталган вариант. */
export const pool =
  globalForDb.pool ??
  new Pool({
    connectionString: process.env.DATABASE_URL ?? "postgres://localhost/panurtex",
    max: 5,
    idleTimeoutMillis: 5000,
  });

if (!globalForDb.pool) {
  globalForDb.pool = pool;
  // Fluid compute токтоордо бош байланыштарды туура жабат
  attachDatabasePool(pool);
}

/**
 * Tagged template: sql`SELECT * FROM t WHERE id = ${id}` → параметрленген суроо ($1, $2, …).
 * SQL-инъекциядан коопсуз: маанилер текстке кошулбайт, өзүнчө жөнөтүлөт.
 */
export async function sql<T = Record<string, unknown>[]>(
  strings: TemplateStringsArray,
  ...values: unknown[]
): Promise<T> {
  const text = strings.reduce((acc, part, i) => acc + `$${i}` + part);
  const res = await pool.query(text, values);
  return res.rows as T;
}

export type Contact = {
  id: number;
  wa_id: string;
  name: string | null;
  status: "new" | "in_progress" | "handoff" | "won" | "lost" | "personal";
  ai_enabled: boolean;
  need: string | null;
  lost_reason: string | null;
  handoff_reason: string | null;
  last_message_at: Date;
  last_inbound_at: Date | null;
  unread: number;
  created_at: Date;
};

export type Message = {
  id: number;
  contact_id: number;
  direction: "in" | "out";
  sender: "customer" | "ai" | "manager" | "system";
  type: string;
  body: string;
  wa_message_id: string | null;
  status: string | null;
  created_at: Date;
};

export async function getSetting(key: string, fallback = ""): Promise<string> {
  const rows = await sql<{ value: string }[]>`SELECT value FROM settings WHERE key = ${key}`;
  return rows[0]?.value ?? fallback;
}

export async function setSetting(key: string, value: string) {
  await sql`
    INSERT INTO settings (key, value) VALUES (${key}, ${value})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
}

export async function upsertContact(waId: string, name?: string | null): Promise<Contact> {
  const [c] = await sql<Contact[]>`
    INSERT INTO contacts (wa_id, name) VALUES (${waId}, ${name ?? null})
    ON CONFLICT (wa_id) DO UPDATE SET name = COALESCE(EXCLUDED.name, contacts.name)
    RETURNING *`;
  return c;
}

/** Билдирүүнү сактайт. wa_message_id мурун келген болсо null кайтарат (дубликат). */
export async function saveMessage(m: {
  contactId: number;
  direction: "in" | "out";
  sender: Message["sender"];
  type?: string;
  body: string;
  waMessageId?: string | null;
  status?: string | null;
}): Promise<Message | null> {
  const rows = await sql<Message[]>`
    INSERT INTO messages (contact_id, direction, sender, type, body, wa_message_id, status)
    VALUES (${m.contactId}, ${m.direction}, ${m.sender}, ${m.type ?? "text"}, ${m.body},
            ${m.waMessageId ?? null}, ${m.status ?? null})
    ON CONFLICT (wa_message_id) DO NOTHING
    RETURNING *`;
  if (!rows[0]) return null;
  if (m.direction === "in") {
    await sql`UPDATE contacts SET last_message_at = now(), last_inbound_at = now(),
              unread = unread + 1 WHERE id = ${m.contactId}`;
  } else {
    await sql`UPDATE contacts SET last_message_at = now() WHERE id = ${m.contactId}`;
  }
  return rows[0];
}

export async function getHistory(contactId: number, limit = 30): Promise<Message[]> {
  const rows = await sql<Message[]>`
    SELECT * FROM messages WHERE contact_id = ${contactId}
    ORDER BY created_at DESC, id DESC LIMIT ${limit}`;
  return rows.reverse();
}

// ---------- Тааныш кардарлар (телефондогу контакттар жана мурунку чаттар) ----------
let phonebookReady: Promise<unknown> | null = null;
function ensurePhonebook() {
  phonebookReady ??= sql`CREATE TABLE IF NOT EXISTS phonebook (
    wa_id TEXT PRIMARY KEY, name TEXT, added_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  return phonebookReady;
}

export async function addKnown(waId: string, name: string | null) {
  await ensurePhonebook();
  await sql`INSERT INTO phonebook (wa_id, name) VALUES (${waId}, ${name})
            ON CONFLICT (wa_id) DO UPDATE SET name = COALESCE(EXCLUDED.name, phonebook.name)`;
}

export async function removeKnown(waId: string) {
  await ensurePhonebook();
  await sql`DELETE FROM phonebook WHERE wa_id = ${waId}`;
}

export async function countKnown(): Promise<number> {
  await ensurePhonebook();
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM phonebook`;
  return n;
}

let oldChatReady: Promise<unknown> | null = null;
function ensureOldChat() {
  oldChatReady ??= sql`CREATE TABLE IF NOT EXISTS old_chat (
    id TEXT PRIMARY KEY, wa_id TEXT NOT NULL, from_me BOOLEAN NOT NULL, body TEXT NOT NULL, ts TIMESTAMPTZ NOT NULL)`
    .then(() => sql`CREATE INDEX IF NOT EXISTS old_chat_wa_ts ON old_chat (wa_id, ts DESC)`);
  return oldChatReady;
}

/** Бот туташканга чейинки эски чаттардын билдирүүлөрүн сактайт (Meta'нын history синхрону). */
export async function addOldChat(rows: { id: string; waId: string; fromMe: boolean; body: string; ts: Date }[]) {
  if (!rows.length) return;
  await ensureOldChat();
  await sql`INSERT INTO old_chat (id, wa_id, from_me, body, ts)
    SELECT * FROM unnest(${rows.map((r) => r.id)}::text[], ${rows.map((r) => r.waId)}::text[],
                         ${rows.map((r) => r.fromMe)}::bool[], ${rows.map((r) => r.body)}::text[],
                         ${rows.map((r) => r.ts.toISOString())}::timestamptz[])
    ON CONFLICT (id) DO NOTHING`;
}

/** Эски чаттын акыркы билдирүүлөрү (эскиден жаңыга карай). */
export async function getOldChat(waId: string, limit = 30) {
  await ensureOldChat();
  const rows = await sql<{ from_me: boolean; body: string; ts: Date }[]>`
    SELECT from_me, body, ts FROM old_chat WHERE wa_id = ${waId} ORDER BY ts DESC LIMIT ${limit}`;
  return rows.reverse();
}

/** Телефондо сакталган аты (мисалы "Апа", "Асан дос"). */
export async function getPhonebookName(waId: string): Promise<string | null> {
  await ensurePhonebook();
  const [r] = await sql<{ name: string | null }[]>`SELECT name FROM phonebook WHERE wa_id = ${waId}`;
  return r?.name ?? null;
}

/** Кардар тааныштыр: телефондун контакттарында бар, же менеджер мурун ага телефондон жазган. */
export async function isKnownCustomer(contactId: number, waId: string): Promise<boolean> {
  await ensurePhonebook();
  const [r] = await sql<{ known: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM phonebook WHERE wa_id = ${waId})
        OR EXISTS (SELECT 1 FROM messages WHERE contact_id = ${contactId} AND sender = 'manager') AS known`;
  return Boolean(r?.known);
}
