import { sql, upsertContact, saveMessage } from "./db";
import { markReadWithTyping, type InboundEvent } from "./whatsapp";
import { replyWithAI, transcribeVoice } from "./ai";

const DEBOUNCE_MS = Number(process.env.REPLY_DEBOUNCE_MS ?? 3000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Webhookтан (же тест-чаттан) келген окуяларды иштетет. */
export async function handleEvents(events: InboundEvent[]) {
  const toReply = new Set<number>();

  for (const e of events) {
    try {
      if (e.kind === "status") {
        await sql`UPDATE messages SET status = ${e.status} WHERE wa_message_id = ${e.messageId}`;
        continue;
      }

      if (e.kind === "echo") {
        // Менеджер телефондогу WhatsApp Business колдонмосунан өзү жазды → бот бул кардарга тыным алат
        const c = await upsertContact(e.waId);
        const saved = await saveMessage({
          contactId: c.id, direction: "out", sender: "manager", body: e.text, waMessageId: e.messageId, status: "sent",
        });
        if (saved) await sql`UPDATE contacts SET ai_enabled = false WHERE id = ${c.id}`;
        continue;
      }

      const c = await upsertContact(e.waId, e.name);
      let body = e.text;
      if (e.type === "audio" && e.mediaId) {
        try {
          body = `🎤 ${await transcribeVoice(e.mediaId)}`;
        } catch (err) {
          console.error("Үндү текстке айландыруу катасы:", err);
          body = "🎤 [үн билдирүү — текстке айландырылган жок]";
        }
      } else if (e.type === "image") {
        body = `🖼 [сүрөт] ${e.text}`.trim();
      }
      const saved = await saveMessage({
        contactId: c.id, direction: "in", sender: "customer", type: e.type, body, waMessageId: e.messageId,
      });
      if (!saved) continue; // дубликат webhook
      await markReadWithTyping(e.messageId);
      if (c.ai_enabled) toReply.add(c.id);
    } catch (err) {
      console.error("Окуяны иштетүү катасы:", err, e);
    }
  }

  if (toReply.size === 0) return;
  // Кардар катары менен бир нече билдирүү жазса, баарын чогултуп бир жолу жооп беребиз
  await sleep(DEBOUNCE_MS);
  await Promise.all(
    [...toReply].map((id) =>
      replyWithAI(id).catch((err) => console.error(`AI жооп катасы (contact ${id}):`, err)),
    ),
  );
}
