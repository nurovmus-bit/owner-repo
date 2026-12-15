import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { handleEvents } from "@/lib/inbound";

export const maxDuration = 120;

const E2E_WA_ID = "996000000099"; // атайын тест номери, текшерүүдөн кийин өчүрүлөт

/**
 * GET /api/health — база жеткиликтүүбү жана таблицалар түзүлгөнбү (эч кандай маалымат чыгарбайт).
 * GET /api/health?e2e=1&key=<WA_VERIFY_TOKEN> — толук текшерүү:
 *   тест-кардардын билдирүүсү → AI жооп → Neon'го жазуу → окуу → тест маалыматты өчүрүү.
 */
export async function GET(req: NextRequest) {
  const started = Date.now();
  try {
    const tables = await sql<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN ('contacts', 'messages', 'settings')
      ORDER BY table_name`;
    const result: Record<string, unknown> = {
      db: "ok",
      tables: tables.map((t) => t.table_name),
      dbLatencyMs: Date.now() - started,
    };

    const key = req.nextUrl.searchParams.get("key") ?? "";
    const expected = process.env.WA_VERIFY_TOKEN ?? "";
    const keyOk =
      expected.length > 0 &&
      key.length === expected.length &&
      crypto.timingSafeEqual(Buffer.from(key), Buffer.from(expected));

    if (req.nextUrl.searchParams.get("e2e") === "1") {
      if (!keyOk) return Response.json({ error: "key туура эмес" }, { status: 403 });
      await sql`DELETE FROM contacts WHERE wa_id = ${E2E_WA_ID}`;
      const t0 = Date.now();
      await handleEvents([{
        kind: "message", waId: E2E_WA_ID, name: "E2E тест",
        messageId: `test_e2e_${crypto.randomUUID()}`, type: "text",
        text: "Саламатсызбы! DTF-басманын баасы канча?",
      }]);
      const transcript = await sql<{ sender: string; body: string }[]>`
        SELECT m.sender, m.body FROM messages m JOIN contacts c ON c.id = m.contact_id
        WHERE c.wa_id = ${E2E_WA_ID} ORDER BY m.id`;
      const [contact] = await sql<{ status: string }[]>`SELECT status FROM contacts WHERE wa_id = ${E2E_WA_ID}`;
      await sql`DELETE FROM contacts WHERE wa_id = ${E2E_WA_ID}`;
      const [left] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM contacts WHERE wa_id = ${E2E_WA_ID}`;
      result.e2e = {
        ok: transcript.some((m) => m.sender === "customer") && transcript.some((m) => m.sender === "ai"),
        roundTripMs: Date.now() - t0,
        contactStatus: contact?.status ?? null,
        transcript,
        cleanedUp: left.n === 0,
      };
    }
    return Response.json(result);
  } catch (err) {
    return Response.json(
      { db: "error", error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
