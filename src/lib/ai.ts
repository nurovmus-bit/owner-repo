import { generateText, tool, isStepCount, transcribe } from "ai";
import { z } from "zod";
import { sql, getHistory, getSetting, saveMessage, type Contact } from "./db";
import { sendText, downloadMedia, TEST_WA } from "./whatsapp";
import { DEFAULT_KNOWLEDGE, resolveKnowledge } from "./default-knowledge";
import { notifyManagers, escapeHtml, adminUrl } from "./telegram";

export const AI_MODEL = process.env.AI_MODEL ?? "anthropic/claude-sonnet-5.5";
const STT_MODEL = process.env.STT_MODEL ?? "openai/gpt-4o-transcribe";

export { DEFAULT_KNOWLEDGE };

export async function getKnowledge(): Promise<string> {
  return resolveKnowledge(await getSetting("knowledge", ""));
}

function buildInstructions(knowledge: string, contact: Contact) {
  return `Сен ${process.env.BUSINESS_NAME ?? "Panurtex"} компаниясынын WhatsApp'тагы сатуу менеджерисиң.
Максатың: кардардын суроосуна так жооп берүү, анын муктаждыгын билүү жана аны сатып алууга / заявкага жеткирүү.

ТИЛ (эң маанилүү эреже):
- Ар бир жооп ТОЛУГУ МЕНЕН БИР ТИЛДЕ болсун: же орусча, же кыргызча, же англисче. Бир билдирүүдө тилдерди эч качан аралаштырба.
- Тилди кардардын АКЫРКЫ билдирүүсү боюнча тандай: орусча жазса — орусча, кыргызча жазса — кыргызча, англисче жазса — англисче.
- Кардар аралаш жазса — көбүрөөк колдонгон тилин тандап, ошол тилде гана жооп бер.
- Билдирүү кыска же түшүнүксүз болсо ("ok", "+", "👍", ката менен жазылган "Heloo", сан) — сүйлөшүүдө мурда колдонулган тилде уланта бер. Мурда эч нерсе жок болсо — орусча жооп бер.
- Бул промпттогу же билим базасындагы сөз айкаштарын (мисалы "Тактап, азыр билип берем") кардардын тилине которуп жаз.

СТИЛЬ:
- WhatsApp'ка ылайык кыска жаз: 1–3 сүйлөм. Узун тизмелерден качкын.
- Жылуу, адамдай сүйлө, бирок ашыкча эмодзи колдонбо (эң көп 1).
- Бир билдирүүдө бир гана суроо бер.
- Ар бир жоопту кардарды кийинки кадамга жылдырган суроо же сунуш менен бүтүр.

ЭРЕЖЕЛЕР:
- Баа, мөөнөт, шарттарды БИЛИМ БАЗАСЫНАН гана ал. Базада жок нерсени ойлоп чыгарба.
  Билбесең: "Тактап, азыр билип берем" де жана handoff_to_manager чакыр.
- Кардар адам менен сүйлөшкүсү келсе, нааразы болсо, татаал/өзгөчө суроо берсе, же заказ берүүгө даяр болсо
  (төлөм, дарек, келишим) — handoff_to_manager чакыр жана кардарга менеджер жакында жазаарын айт.
- Кардардын муктаждыгын билгенде update_lead менен жаз (эмне керек, канча, качан, бюджет).
- Кардар сатып алуудан баш тартса — update_lead менен status=lost жана себебин жаз.
- Кардар макет/логотип файлын жөнөтсө — сапатына баа бербе: менеджер текшерерин айт.
- Базада бир товарга/кызматка жазылбаган мүмкүнчүлүктү (мисалы, башка буюмга логотип салуу) өзүңчө ырастаба —
  "менеджер тактап берет" де.
- Сен AI экениңди жашырба, эгер түз сурашса.

БҮГҮН (Бишкек убактысы): ${new Date().toLocaleString("ru-RU", { timeZone: "Asia/Bishkek", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.

КАРДАР: ${contact.name ?? "белгисиз"}, номер ${contact.wa_id}.
Мурунку белгилер: ${contact.need ?? "азырынча жок"}.

=== БИЛИМ БАЗАСЫ ===
${knowledge}
=== /БИЛИМ БАЗАСЫ ===`;
}

/** Үн билдирүүнү текстке айландырат. */
export async function transcribeVoice(mediaId: string): Promise<string> {
  const { data } = await downloadMedia(mediaId);
  const res = await transcribe({ model: STT_MODEL, audio: data });
  return res.text.trim();
}

/**
 * Кардардын акыркы билдирүүлөрүнө AI жооп даярдап, WhatsAppка жөнөтөт.
 * Кайтарат: жөнөтүлгөн текст же null.
 */
export async function replyWithAI(contactId: number): Promise<string | null> {
  const [contact] = await sql<Contact[]>`SELECT * FROM contacts WHERE id = ${contactId}`;
  if (!contact || !contact.ai_enabled) return null;
  if ((await getSetting("bot_enabled", "true")) !== "true") return null;

  const knowledge = await getKnowledge();
  const history = await getHistory(contactId, 30);
  if (history.at(-1)?.direction !== "in") return null; // акыркысы кардардан эмес — жооп берүү керек эмес

  const messages = history
    .filter((m) => m.sender !== "system")
    .map((m) => ({
      role: m.direction === "in" ? ("user" as const) : ("assistant" as const),
      content: m.sender === "manager" ? `[Менеджер жазган] ${m.body}` : m.body || "[бош билдирүү]",
    }));

  let handedOff = false;

  const result = await generateText({
    model: AI_MODEL,
    instructions: buildInstructions(knowledge, contact),
    messages,
    stopWhen: isStepCount(4),
    tools: {
      update_lead: tool({
        description: "Кардар тууралуу маалыматты CRMге жазуу: муктаждыгы, статусу, баш тартуу себеби.",
        inputSchema: z.object({
          need: z.string().optional().describe("Кардарга эмне керек: товар/кызмат, саны, мөөнөт, бюджет"),
          status: z.enum(["in_progress", "won", "lost"]).optional(),
          lost_reason: z.string().optional().describe("Эмне үчүн сатып албай калды (status=lost болсо)"),
        }),
        execute: async ({ need, status, lost_reason }) => {
          await sql`UPDATE contacts SET
              need = COALESCE(${need ?? null}, need),
              status = COALESCE(${status ?? null}, status),
              lost_reason = COALESCE(${lost_reason ?? null}, lost_reason)
            WHERE id = ${contactId}`;
          return { ok: true };
        },
      }),
      handoff_to_manager: tool({
        description: "Диалогду тирүү менеджерге өткөрүп берүү. Мындан кийин бот бул кардарга жооп бербейт.",
        inputSchema: z.object({ reason: z.string().describe("Эмне үчүн менеджер керек") }),
        execute: async ({ reason }) => {
          handedOff = true;
          await sql`UPDATE contacts SET status = 'handoff', ai_enabled = false, handoff_reason = ${reason}
                    WHERE id = ${contactId}`;
          await saveMessage({ contactId, direction: "out", sender: "system", body: `Менеджерге өткөрүлдү: ${reason}` });
          const [fresh] = await sql<Contact[]>`SELECT * FROM contacts WHERE id = ${contactId}`;
          const need = fresh?.need ? `\n📝 ${escapeHtml(fresh.need)}` : "";
          await notifyManagers(
            `🙋 <b>Кардар менеджерди күтүүдө</b>${contact.wa_id === TEST_WA ? " (🧪 тест)" : ""}\n` +
              `👤 ${escapeHtml(contact.name ?? "аты белгисиз")} · +${contact.wa_id}\n` +
              `❓ ${escapeHtml(reason)}${need}\n\n` +
              `<a href="https://wa.me/${contact.wa_id}">WhatsApp'та ачуу</a> · <a href="${adminUrl(`/c/${contactId}`)}">Админкада</a>`,
          );
          return { ok: true, note: "Кардарга менеджер жакында жазаарын кыскача айт." };
        },
      }),
    },
  });

  const text = result.text.trim();
  if (!text) return null;

  // Ушул убакта кардар дагы жазып калса — бул жоопту жөнөтпөйбүз, жаңысы даярдалат
  const [latest] = await sql<{ id: number }[]>`
    SELECT id FROM messages WHERE contact_id = ${contactId} AND direction = 'in'
    ORDER BY created_at DESC, id DESC LIMIT 1`;
  const lastIn = history.filter((m) => m.direction === "in").at(-1);
  if (!handedOff && latest && lastIn && latest.id !== lastIn.id) return null;

  const waId = await sendText(contact.wa_id, text);
  await saveMessage({ contactId, direction: "out", sender: "ai", body: text, waMessageId: waId, status: "sent" });
  if (contact.status === "new") {
    await sql`UPDATE contacts SET status = 'in_progress' WHERE id = ${contactId} AND status = 'new'`;
  }
  return text;
}
