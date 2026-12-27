import crypto from "node:crypto";
import { getSetting } from "./db";

/**
 * Meta WhatsApp Cloud API менен иштөө.
 * Туташуу маалыматы env'ден (WA_*) же админ-панелдеги «WhatsApp туташтыруу» бетинен (DB settings) алынат.
 * Токен жок болсо — "тест режим": билдирүүлөр WhatsAppка кетпейт, консолго гана жазылат.
 */
const GRAPH = `https://graph.facebook.com/${process.env.WA_GRAPH_VERSION ?? "v24.0"}`;

export type WaConfig = { token: string; phoneNumberId: string; appSecret: string; wabaId: string };

let cache: { at: number; cfg: WaConfig } | null = null;

export async function getWaConfig(): Promise<WaConfig> {
  if (cache && Date.now() - cache.at < 30_000) return cache.cfg;
  const cfg: WaConfig = {
    token: process.env.WA_ACCESS_TOKEN || (await getSetting("wa_access_token")),
    phoneNumberId: process.env.WA_PHONE_NUMBER_ID || (await getSetting("wa_phone_number_id")),
    appSecret: process.env.WA_APP_SECRET || (await getSetting("wa_app_secret")),
    wabaId: process.env.WA_WABA_ID || (await getSetting("wa_waba_id")),
  };
  cache = { at: Date.now(), cfg };
  return cfg;
}

export function resetWaConfigCache() {
  cache = null;
}

export async function isLive() {
  const c = await getWaConfig();
  return Boolean(c.token && c.phoneNumberId);
}

export async function graph(path: string, body?: unknown, method = "POST") {
  const { token } = await getWaConfig();
  const res = await fetch(`${GRAPH}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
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
/** Админкадагы «Тест-чат» кардарынын номери — ага WhatsApp аркылуу эч нерсе жөнөтүлбөйт. */
export const TEST_WA = "996700000001";

export async function sendText(to: string, text: string): Promise<string> {
  if (to === TEST_WA || !(await isLive())) {
    console.log(`[WA тест режим] → ${to}: ${text}`);
    return `test_${crypto.randomUUID()}`;
  }
  const { phoneNumberId } = await getWaConfig();
  const json = await graph(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: { body: text, preview_url: true },
  });
  return json.messages?.[0]?.id ?? `unknown_${crypto.randomUUID()}`;
}

/** Бекитилген шаблон жөнөтүү (24 сааттык терезеден тышкары, мисалы hello_world). */
export async function sendTemplate(to: string, name: string, language = "en_US"): Promise<string> {
  const { phoneNumberId } = await getWaConfig();
  const json = await graph(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: { name, language: { code: language } },
  });
  return json.messages?.[0]?.id ?? "";
}

/** Баскычтуу билдирүү (24 сааттык терезе ачык болгондо гана). Баскыч аты 20 белгиден ашпайт. */
export async function sendButtons(to: string, text: string, buttons: { id: string; title: string }[]): Promise<string> {
  if (to === TEST_WA || !(await isLive())) {
    console.log(`[WA тест режим] → ${to}: ${text} ${JSON.stringify(buttons)}`);
    return `test_${crypto.randomUUID()}`;
  }
  const { phoneNumberId } = await getWaConfig();
  const json = await graph(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp", to, type: "interactive",
    interactive: {
      type: "button",
      body: { text },
      action: { buttons: buttons.map((b) => ({ type: "reply", reply: b })) },
    },
  });
  return json.messages?.[0]?.id ?? `unknown_${crypto.randomUUID()}`;
}

/** Сүрөт же файл жөнөтөт (24 сааттык терезе ачык болгондо). Meta аны шилтемеден өзү алат. */
export async function sendMedia(
  to: string, f: { url: string; mime: string; size: number; name: string }, caption = "", asDocument = false,
): Promise<string> {
  if (to === TEST_WA || !(await isLive())) {
    console.log(`[WA тест режим] → ${to}: файл ${f.name} ${caption}`);
    return `test_${crypto.randomUUID()}`;
  }
  const { phoneNumberId } = await getWaConfig();
  // WhatsApp сүрөт катары JPG/PNG жана 5 МБга чейин гана алат, калганы документ болуп кетет
  const image = !asDocument && /^image\/(jpeg|png)$/.test(f.mime) && f.size <= 5 * 1024 * 1024;
  const json = await graph(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp", to,
    ...(image
      ? { type: "image", image: { link: f.url, ...(caption && { caption }) } }
      : { type: "document", document: { link: f.url, filename: f.name, ...(caption && { caption }) } }),
  });
  return json.messages?.[0]?.id ?? `unknown_${crypto.randomUUID()}`;
}

/** Өзгөрмөлүү жана баскычтуу бекитилген шаблон (24 сааттан тышкары). */
export async function sendTemplateFull(
  to: string, name: string, language: string, params: string[],
  buttons: { type: "quick_reply" | "url"; value: string }[] = [],
): Promise<string> {
  if (to === TEST_WA || !(await isLive())) {
    console.log(`[WA тест режим] → ${to}: шаблон ${name} ${JSON.stringify(params)}`);
    return `test_${crypto.randomUUID()}`;
  }
  const { phoneNumberId } = await getWaConfig();
  const json = await graph(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp", to, type: "template",
    template: {
      name,
      language: { code: language },
      components: [
        // Meta өзгөрмөдө жаңы сапка жана катар боштуктарга уруксат бербейт
        { type: "body", parameters: params.map((p) => ({ type: "text", text: p.replace(/\s+/g, " ").trim() || "-" })) },
        ...buttons.map((b, i) => ({
          type: "button", sub_type: b.type, index: String(i),
          parameters: [b.type === "url" ? { type: "text", text: b.value } : { type: "payload", payload: b.value }],
        })),
      ],
    },
  });
  return json.messages?.[0]?.id ?? `unknown_${crypto.randomUUID()}`;
}

/** Билдирүүнү "окулду" деп белгилеп, "жазып жатат..." индикаторун көрсөтөт. */
export async function markReadWithTyping(messageId: string) {
  if (!(await isLive()) || messageId.startsWith("test_")) return;
  const { phoneNumberId } = await getWaConfig();
  await graph(`${phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId,
    typing_indicator: { type: "text" },
  }).catch((e) => console.warn("markRead:", e.message));
}

/** Медиа файлды (үн билдирүү ж.б.) жүктөп алат. */
export async function downloadMedia(mediaId: string): Promise<{ data: Uint8Array; mime: string }> {
  const meta = await graph(mediaId, undefined, "GET");
  const { token } = await getWaConfig();
  const res = await fetch(meta.url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`media download ${res.status}`);
  return { data: new Uint8Array(await res.arrayBuffer()), mime: meta.mime_type ?? "audio/ogg" };
}

/** Meta webhookтун X-Hub-Signature-256 колун текшерет. */
export async function verifySignature(rawBody: string, header: string | null): Promise<boolean> {
  const secret = (await getWaConfig()).appSecret;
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
      type: "text" | "audio" | "image" | "document" | "other";
      text: string;
      mediaId?: string;
      fileName?: string;
      action?: string; // басылган баскычтын id/payload'у
      replyTo?: string; // кайсы билдирүүгө жооп (reply)
    }
  | { kind: "echo"; waId: string; messageId: string; text: string } // менеджер WhatsApp Business колдонмосунан жазды
  | { kind: "status"; messageId: string; status: string }
  | { kind: "known"; waId: string; name: string | null; remove?: boolean } // телефондогу контакт же мурунку чат (coexistence синхрону)
  | { kind: "history"; rows: HistoryRow[] }; // бот туташканга чейинки эски чаттардын билдирүүлөрү

export type HistoryRow = { id: string; waId: string; fromMe: boolean; body: string; ts: Date };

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
          const base = { kind: "message" as const, waId: m.from, name: names.get(m.from) ?? null, messageId: m.id, replyTo: m.context?.id as string | undefined };
          if (m.type === "text") events.push({ ...base, type: "text", text: m.text?.body ?? "" });
          else if (m.type === "audio") events.push({ ...base, type: "audio", text: "", mediaId: m.audio?.id });
          else if (m.type === "image") events.push({ ...base, type: "image", text: m.image?.caption ?? "", mediaId: m.image?.id });
          else if (m.type === "document")
            events.push({ ...base, type: "document", text: m.document?.caption ?? "", mediaId: m.document?.id, fileName: m.document?.filename });
          else if (m.type === "button") events.push({ ...base, type: "text", text: m.button?.text ?? "", action: m.button?.payload });
          else if (m.type === "interactive")
            events.push({ ...base, type: "text", text: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "", action: m.interactive?.button_reply?.id });
          else events.push({ ...base, type: "other", text: `[${m.type}]` });
        }
        for (const s of v.statuses ?? []) events.push({ kind: "status", messageId: s.id, status: s.status });
      }
      if (change.field === "smb_app_state_sync") {
        for (const it of v.state_sync ?? []) {
          const num = String(it.contact?.phone_number ?? "").replace(/\D/g, "");
          if (it.type === "contact" && num)
            events.push({ kind: "known", waId: num, name: it.contact?.full_name ?? null, remove: it.action === "remove" });
        }
      }
      if (change.field === "history") {
        for (const h of v.history ?? []) {
          const rows: HistoryRow[] = [];
          for (const t of h.threads ?? []) {
            const num = String(t.id ?? "").replace(/\D/g, "");
            if (!num) continue;
            events.push({ kind: "known", waId: num, name: null });
            for (const m of t.messages ?? []) {
              if (!m.id) continue;
              const from = String(m.from ?? "").replace(/\D/g, "");
              const body =
                m.text?.body ?? m.image?.caption ?? m.video?.caption ?? m.document?.caption ?? (m.type ? `[${m.type}]` : "");
              if (!body) continue;
              rows.push({ id: m.id, waId: num, fromMe: from !== num, body: String(body).slice(0, 2000), ts: new Date(Number(m.timestamp) * 1000 || Date.now()) });
            }
          }
          if (rows.length) events.push({ kind: "history", rows });
        }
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
