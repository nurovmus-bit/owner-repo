import crypto from "node:crypto";

/**
 * Meta WhatsApp Cloud API менен иштөө.
 * WA_ACCESS_TOKEN жок болсо — "тест режим": билдирүүлөр WhatsAppка кетпейт,
 * консолго гана жазылат. Бул Meta туташканга чейин бардыгын текшерүүгө мүмкүндүк берет.
 */
const GRAPH = `https://graph.facebook.com/${process.env.WA_GRAPH_VERSION ?? "v24.0"}`;

export const isLive = () => Boolean(process.env.WA_ACCESS_TOKEN && process.env.WA_PHONE_NUMBER_ID);

async function graph(path: string, body?: unknown, method = "POST") {
  const res = await fetch(`${GRAPH}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.WA_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`WhatsApp API ${res.status}: ${JSON.stringify(json)}`);
  }
  return json;
}

/** Кардарга текст жөнөтөт. WhatsApp message id кайтарат. */
export async function sendText(to: string, text: string): Promise<string> {
  if (!isLive()) {
    console.log(`[WA тест режим] → ${to}: ${text}`);
    return `test_${crypto.randomUUID()}`;
  }
  const json = await graph(`${process.env.WA_PHONE_NUMBER_ID}/messages`, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: { body: text, preview_url: true },
  });
  return json.messages?.[0]?.id ?? `unknown_${crypto.randomUUID()}`;
}

/** Билдирүүнү "окулду" деп белгилеп, "жазып жатат..." индикаторун көрсөтөт. */
export async function markReadWithTyping(messageId: string) {
  if (!isLive() || messageId.startsWith("test_")) return;
  await graph(`${process.env.WA_PHONE_NUMBER_ID}/messages`, {
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
    typing_indicator: { type: "text" },
  }).catch((e) => console.warn("markRead:", e.message));
}

/** Медиа файлды (үн билдирүү ж.б.) жүктөп алат. */
export async function downloadMedia(mediaId: string): Promise<{ data: Uint8Array; mime: string }> {
  const meta = await graph(mediaId, undefined, "GET");
  const res = await fetch(meta.url, {
    headers: { Authorization: `Bearer ${process.env.WA_ACCESS_TOKEN}` },
  });
  if (!res.ok) throw new Error(`media download ${res.status}`);
  return { data: new Uint8Array(await res.arrayBuffer()), mime: meta.mime_type ?? "audio/ogg" };
}

/** Meta webhookтун X-Hub-Signature-256 колун текшерет. */
export function verifySignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.WA_APP_SECRET;
  if (!secret) return true; // App Secret коюлганга чейин текшерилбейт
  if (!header?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const got = header.slice(7);
  return got.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

// ---------- Webhook payload'ун талдоо ----------

export type InboundEvent =
  | {
      kind: "message";
      waId: string;
      name: string | null;
      messageId: string;
      type: "text" | "audio" | "image" | "other";
      text: string;
      mediaId?: string;
    }
  | { kind: "echo"; waId: string; messageId: string; text: string } // менеджер WhatsApp Business колдонмосунан жазды
  | { kind: "status"; messageId: string; status: string };

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parseWebhook(payload: any): InboundEvent[] {
  const events: InboundEvent[] = [];
  for (const entry of payload?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      if (change.field === "messages") {
        const names = new Map<string, string>(
          (v.contacts ?? []).map((c: any) => [c.wa_id, c.profile?.name]),
        );
        for (const m of v.messages ?? []) {
          const base = { kind: "message" as const, waId: m.from, name: names.get(m.from) ?? null, messageId: m.id };
          if (m.type === "text") events.push({ ...base, type: "text", text: m.text?.body ?? "" });
          else if (m.type === "audio") events.push({ ...base, type: "audio", text: "", mediaId: m.audio?.id });
          else if (m.type === "image") events.push({ ...base, type: "image", text: m.image?.caption ?? "", mediaId: m.image?.id });
          else if (m.type === "button") events.push({ ...base, type: "text", text: m.button?.text ?? "" });
          else if (m.type === "interactive")
            events.push({ ...base, type: "text", text: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "" });
          else events.push({ ...base, type: "other", text: `[${m.type}]` });
        }
        for (const s of v.statuses ?? []) events.push({ kind: "status", messageId: s.id, status: s.status });
      }
      if (change.field === "smb_message_echoes") {
        for (const m of v.message_echoes ?? []) {
          events.push({ kind: "echo", waId: m.to, messageId: m.id, text: m.text?.body ?? `[${m.type}]` });
        }
      }
    }
  }
  return events;
}
