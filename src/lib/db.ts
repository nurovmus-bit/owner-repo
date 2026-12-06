import postgres from "postgres";

const globalForDb = globalThis as unknown as { sql?: postgres.Sql };

export const sql =
  globalForDb.sql ??
  postgres(process.env.DATABASE_URL ?? "postgres://localhost/conurtex", {
    max: 5,
    idle_timeout: 20,
  });

if (process.env.NODE_ENV !== "production") globalForDb.sql = sql;

export type Contact = {
  id: number;
  wa_id: string;
  name: string | null;
  status: "new" | "in_progress" | "handoff" | "won" | "lost";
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
