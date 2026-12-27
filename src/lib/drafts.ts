import { sql } from "./db";

/** Бот кардар менен сүйлөшүп чогулткан заказдын долбоору. Менеджер текшерип, бир баскыч менен заказ ачат. */
export type Draft = {
  id: number; contact_id: number; client: string; phone: string; what: string; qty: string;
  due: string | null; total: number | null; kind: string | null; design: boolean | null; notes: string;
  status: "open" | "used" | "dismissed"; order_id: number | null; created_at: Date; updated_at: Date;
};
export type DraftInput = {
  client: string; phone: string; what: string; qty: string;
  due?: string | null; total?: number | null; kind?: string | null; design?: boolean | null; notes?: string;
};

let ready: Promise<unknown> | null = null;
export function ensureDrafts() {
  ready ??= sql`
    CREATE TABLE IF NOT EXISTS order_drafts (
      id         BIGSERIAL PRIMARY KEY,
      contact_id BIGINT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      client     TEXT NOT NULL DEFAULT '',
      phone      TEXT NOT NULL DEFAULT '',
      what       TEXT NOT NULL DEFAULT '',
      qty        TEXT NOT NULL DEFAULT '',
      due        DATE,
      total      INT,
      kind       TEXT,                         -- dtf | sub | flag
      design     BOOLEAN,                      -- дизайн керекпи
      notes      TEXT NOT NULL DEFAULT '',
      status     TEXT NOT NULL DEFAULT 'open', -- open | used | dismissed
      order_id   BIGINT REFERENCES orders(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`.then(() => sql`CREATE UNIQUE INDEX IF NOT EXISTS order_drafts_open_idx ON order_drafts(contact_id) WHERE status = 'open'`)
    .catch((e) => { ready = null; throw e; });
  return ready;
}


/** Кардардын ачык долбоорун жаңыртат же жаңысын ачат. */
export async function saveDraft(contactId: number, d: DraftInput): Promise<number> {
  await ensureDrafts();
  const [r] = await sql<{ id: number }[]>`
    INSERT INTO order_drafts (contact_id, client, phone, what, qty, due, total, kind, design, notes)
    VALUES (${contactId}, ${d.client}, ${d.phone}, ${d.what}, ${d.qty}, ${d.due ?? null}, ${d.total ?? null},
            ${d.kind ?? null}, ${d.design ?? null}, ${d.notes ?? ""})
    ON CONFLICT (contact_id) WHERE status = 'open' DO UPDATE SET
      client = EXCLUDED.client, phone = EXCLUDED.phone,
      what = COALESCE(NULLIF(EXCLUDED.what, ''), order_drafts.what),
      qty = COALESCE(NULLIF(EXCLUDED.qty, ''), order_drafts.qty),
      due = COALESCE(EXCLUDED.due, order_drafts.due),
      total = COALESCE(EXCLUDED.total, order_drafts.total),
      kind = COALESCE(EXCLUDED.kind, order_drafts.kind),
      design = COALESCE(EXCLUDED.design, order_drafts.design),
      notes = COALESCE(NULLIF(EXCLUDED.notes, ''), order_drafts.notes),
      updated_at = now()
    RETURNING id`;
  return r.id;
}

export async function getDraft(id: number): Promise<Draft | undefined> {
  if (!Number.isSafeInteger(id)) return undefined;
  await ensureDrafts();
  const [d] = await sql<Draft[]>`SELECT *, due::text AS due FROM order_drafts WHERE id = ${id}`;
  return d;
}
export async function openDraftFor(contactId: number): Promise<Draft | undefined> {
  await ensureDrafts();
  const [d] = await sql<Draft[]>`SELECT *, due::text AS due FROM order_drafts WHERE contact_id = ${contactId} AND status = 'open'`;
  return d;
}
export async function listOpenDrafts(): Promise<Draft[]> {
  await ensureDrafts();
  return sql<Draft[]>`SELECT *, due::text AS due FROM order_drafts WHERE status = 'open' ORDER BY updated_at DESC LIMIT 50`;
}
export async function closeDraft(id: number, status: "used" | "dismissed", orderId: number | null = null) {
  await ensureDrafts();
  await sql`UPDATE order_drafts SET status = ${status}, order_id = ${orderId}, updated_at = now() WHERE id = ${id} AND status = 'open'`;
}
