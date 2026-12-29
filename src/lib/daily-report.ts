import { sql, getSetting } from "./db";
import { getKnowledge } from "./ai";
import { dailyReport } from "./review";
import { notifyManagers, escapeHtml } from "./telegram";

/** Акыркы 24 сааттагы бот катышкан маектерди текшерип, Telegram'га отчёт жиберет. */
export async function runDailyReport() {
  if ((await getSetting("daily_report_enabled", "true")) !== "true") return { skipped: true };
  const rows = await sql<{ contact_id: number; who: string; direction: string; sender: string; body: string }[]>`
    SELECT m.contact_id, COALESCE(NULLIF(c.name, ''), '+' || c.wa_id) AS who, m.direction, m.sender, m.body
    FROM messages m JOIN contacts c ON c.id = m.contact_id
    WHERE m.created_at > now() - interval '24 hours'
      AND m.contact_id IN (SELECT contact_id FROM messages WHERE sender = 'ai' AND created_at > now() - interval '24 hours')
    ORDER BY m.contact_id, m.id`;
  if (!rows.length) return { chats: 0 };
  const byChat = new Map<number, string[]>();
  for (const r of rows) {
    const who = r.direction === "in" ? "Кардар" : r.sender === "ai" ? "Бот" : r.sender === "manager" ? "Менеджер" : "Система";
    const lines = byChat.get(r.contact_id) ?? [`=== Маек: ${r.who} (№${r.contact_id}) ===`];
    lines.push(`${who}: ${(r.body || "[файл]").slice(0, 400)}`);
    byChat.set(r.contact_id, lines);
  }
  const chats = [...byChat.values()].map((l) => l.join("\n")).join("\n\n");
  const report = await dailyReport({ knowledge: await getKnowledge(), chats });
  await notifyManagers(`📋 <b>Боттун күндүк отчёту</b> (${byChat.size} маек)\n\n${escapeHtml(report.slice(0, 3500))}`);
  return { chats: byChat.size };
}
