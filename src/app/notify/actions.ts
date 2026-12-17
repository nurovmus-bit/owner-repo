"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSetting, setSetting } from "@/lib/db";
import { getTgConfig, notifyManagers, tg } from "@/lib/telegram";

const back = (msg: string) => redirect(`/notify?msg=${encodeURIComponent(msg)}`);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function saveTgToken(formData: FormData) {
  const token = String(formData.get("token") ?? "").trim();
  if (!token) back("⚠ Токенди жазыңыз");
  if (!/^\d+:[\w-]{30,}$/.test(token)) back("⚠ Токен туура эмес окшойт (мисалы: 123456789:AA…). @BotFather берген толук сапты көчүрүңүз.");
  let msg = "";
  try {
    const me = await tg<{ username: string }>(token, "getMe");
    await setSetting("tg_bot_token", token);
    msg = `✅ Бот табылды: @${me.username}. Эми Telegram'дан ушул ботко /start деп жазыңыз да, «Chat ID'ни табуу» баскычын басыңыз.`;
  } catch (e) {
    msg = `⚠ Telegram токенди кабыл алган жок: ${errText(e)}`;
  }
  revalidatePath("/notify");
  back(msg);
}

/** Ботко акыркы жазгандардын chat ID'лерин табат жана тизмеге кошот. */
export async function findChats() {
  const { token } = await getTgConfig();
  if (!token) back("⚠ Адегенде бот токенин сактаңыз");
  let msg = "";
  try {
    type Upd = { message?: { chat: { id: number; title?: string; first_name?: string; username?: string; type: string } }; my_chat_member?: { chat: { id: number; title?: string; type: string } } };
    const updates = await tg<Upd[]>(token, "getUpdates", { limit: 100, timeout: 0 });
    const found = new Map<string, string>();
    for (const u of updates) {
      const c = u.message?.chat ?? u.my_chat_member?.chat;
      if (!c) continue;
      const name = ("title" in c && c.title) || ("first_name" in c && c.first_name) || ("username" in c && c.username) || c.type;
      found.set(String(c.id), String(name));
    }
    if (found.size === 0) {
      msg = "⚠ Ботко эч ким жазган жок. Telegram'дан ботту ачып, /start деп жазыңыз (же ботту менеджерлер тобуна кошуңуз), анан кайра басыңыз.";
    } else {
      const current = (await getSetting("tg_chat_ids")).split(/[\s,]+/).filter(Boolean);
      const merged = [...new Set([...current, ...found.keys()])];
      await setSetting("tg_chat_ids", merged.join(","));
      msg = `✅ Табылды жана кошулду: ${[...found].map(([id, n]) => `${n} (${id})`).join(", ")}. Эми «Тест билдирүү» баскычын басыңыз.`;
    }
  } catch (e) {
    msg = `⚠ ${errText(e)}`;
  }
  revalidatePath("/notify");
  back(msg);
}

export async function saveChatIds(formData: FormData) {
  const ids = String(formData.get("chat_ids") ?? "").split(/[\s,]+/).filter((x) => /^-?\d+$/.test(x));
  await setSetting("tg_chat_ids", ids.join(","));
  revalidatePath("/notify");
  back(`✅ Сакталды: ${ids.length} алуучу`);
}

export async function sendTgTest() {
  const n = await notifyManagers("🔔 <b>Panurtex бот</b>\nТест билдирүү: менеджерге эскертмелер иштеп жатат ✅");
  back(n > 0 ? `✅ ${n} алуучуга жөнөтүлдү — Telegram'ды текшериңиз` : "⚠ Жөнөтүлгөн жок: токен же chat ID жок, же Telegram ката кайтарды (Vercel логдорун караңыз).");
}

export async function setNotifyNew(formData: FormData) {
  await setSetting("tg_notify_new", formData.get("on") ? "true" : "false");
  revalidatePath("/notify");
  back("✅ Сакталды");
}
