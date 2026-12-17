import { getSetting } from "./db";

const TG = "https://api.telegram.org";

export async function getTgConfig() {
  const token = process.env.TG_BOT_TOKEN || (await getSetting("tg_bot_token"));
  const chatIds = (process.env.TG_CHAT_IDS || (await getSetting("tg_chat_ids")))
    .split(/[\s,]+/)
    .filter(Boolean);
  return { token, chatIds };
}

export async function tg<T = unknown>(token: string, method: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${TG}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
    cache: "no-store",
  });
  const json = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!json.ok) throw new Error(json.description ?? `Telegram ${method}: HTTP ${res.status}`);
  return json.result;
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Менеджерлерге Telegram аркылуу билдирүү жөнөтөт. Ката болсо ботту токтотпойт — логго гана жазат. */
export async function notifyManagers(html: string): Promise<number> {
  try {
    const { token, chatIds } = await getTgConfig();
    if (!token || chatIds.length === 0) return 0;
    let sent = 0;
    for (const chat_id of chatIds) {
      try {
        await tg(token, "sendMessage", { chat_id, text: html, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
        sent++;
      } catch (e) {
        console.error(`[telegram] ${chat_id}:`, e instanceof Error ? e.message : e);
      }
    }
    return sent;
  } catch (e) {
    console.error("[telegram]", e instanceof Error ? e.message : e);
    return 0;
  }
}

export function adminUrl(path: string) {
  const host = process.env.APP_URL?.replace(/^https?:\/\//, "") || process.env.VERCEL_PROJECT_PRODUCTION_URL || "panurtex-whatsapp-bot.vercel.app";
  return `https://${host}${path}`;
}
