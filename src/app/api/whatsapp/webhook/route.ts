import { after, type NextRequest } from "next/server";
import { parseWebhook, verifySignature } from "@/lib/whatsapp";
import { handleEvents } from "@/lib/inbound";

export const maxDuration = 120;

/** Meta webhookту текшерүү (Meta App → WhatsApp → Configuration). */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  if (p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === process.env.WA_VERIFY_TOKEN) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

/** Кардарлардын билдирүүлөрү ушул жерге келет. */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get("x-hub-signature-256")))) {
    return new Response("Bad signature", { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const events = parseWebhook(payload);
  // Meta'га дароо 200 кайтарабыз, иштетүү фондо жүрөт
  after(() => handleEvents(events));
  return Response.json({ ok: true, events: events.length });
}
