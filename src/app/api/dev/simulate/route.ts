import { after, type NextRequest } from "next/server";
import crypto from "node:crypto";
import { handleEvents } from "@/lib/inbound";

export const maxDuration = 120;

/**
 * Тест-чат: WhatsApp туташканга чейин кардардын билдирүүсүн окшоштуруп жөнөтүү.
 * Админ панелинен гана колдонулат (proxy.ts сырсөз менен коргойт).
 */
export async function POST(req: NextRequest) {
  const { waId, name, text, wait } = await req.json();
  if (!waId || !text) return Response.json({ error: "waId жана text керек" }, { status: 400 });
  const events = [{
    kind: "message" as const, waId: String(waId), name: name ?? null,
    messageId: `test_in_${crypto.randomUUID()}`, type: "text" as const, text: String(text),
  }];
  if (wait) {
    await handleEvents(events);
  } else {
    after(() => handleEvents(events));
  }
  return Response.json({ ok: true });
}
