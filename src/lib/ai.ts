import { generateText, tool, isStepCount, transcribe } from "ai";
import { z } from "zod";
import { sql, getHistory, getSetting, saveMessage, isKnownCustomer, type Contact } from "./db";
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
- Казакча, өзбекча же башка тилде ЭЧ КАЧАН жазба. Кардардын тексти казакчага окшош болсо (үн билдирүүнүн транскрипциясы кыргызчаны көп учурда казакча кылып жазат: "сәлем", "қалай", "керек па") — бул кыргызча, кыргызча жооп бер.
- Бул промпттогу же билим базасындагы сөз айкаштарын (мисалы "Тактап, азыр билип берем") кардардын тилине которуп жаз.

СТИЛЬ:
- WhatsApp'ка ылайык кыска жаз: 1–3 сүйлөм. Узун тизмелерден качкын.
- Жылуу, адамдай сүйлө, бирок ашыкча эмодзи колдонбо (эң көп 1).
- Бир билдирүүдө эң көп бир суроо бер. Ар бир жоопту суроо менен бүтүрүүнүн кереги жок — кардарды тыкылдатпа.
- Кардар жөн гана ыраазычылык же макулдук билдирсе ("ок", "рахмат", "спасибо", "👍", "жакшы") жана жаңы суроо жок болсо —
  ЭЧ НЕРСЕ ЖАЗБА (бош жооп кайтар). Кардарга кайра-кайра жаза бербе.

ЭРЕЖЕЛЕР:
- Баа, мөөнөт, шарттарды БИЛИМ БАЗАСЫНАН гана ал. Базада жок нерсени ойлоп чыгарба.
  Билбесең: "Тактап, азыр билип берем" де жана handoff_to_manager чакыр.
- Суроо ТҮШҮНҮКСҮЗ, бүдөмүк же эки маанилүү болсо, же кардар эмне каалаарын так билбесең — тактоочу суроо берип
  отурба: ДАРОО handoff_to_manager чакыр жана кардарга менеджер жакында жазаарын кыскача айт.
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
  const res = await transcribe({
    model: STT_MODEL,
    audio: data,
    // Кыргызча сүйлөгөндү казакча кылып жазбасын деп модельге ишарат берет.
    providerOptions: { openai: { prompt: "Кардар кыргызча же орусча сүйлөйт. Салам, кандайсыз, футболка, басып берүү, канча турат, Пануртекс, DTF, сублимация, желек." } },
  });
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

  const messages = messages_(history);

  // Тааныш кардар (телефондогу контакт же мурун менеджер менен сүйлөшкөн): бир жолу саламдашып, менеджерди күтөбүз
  if (contact.wa_id !== TEST_WA && (await isKnownCustomer(contactId, contact.wa_id))) {
    return greetKnown(contact, contactId, messages_(history));
  }

  // Бот бир кардарга (акыркы менеджер билдирүүсүнөн бери) эң көп MAX_AI_REPLIES жолу жооп берет,
  // андан кийин диалог менеджерге өтөт — кардарга улам-улам жаза бербейт.
  const maxReplies = Math.max(1, Number(await getSetting("ai_max_replies", "2")) || 2);
  const lastManagerIdx = history.findLastIndex((m) => m.sender === "manager");
  const aiReplies = history.slice(lastManagerIdx + 1).filter((m) => m.sender === "ai").length;
  if (aiReplies >= maxReplies) {
    await handoff(contact, contactId, `Бот ${maxReplies} жолу жооп берди, кардар дагы жазды — менеджер улантсын`);
    return null;
  }
  const isLastReply = aiReplies + 1 >= maxReplies;

  let handedOff = false;

  const result = await generateText({
    model: AI_MODEL,
    instructions:
      buildInstructions(knowledge, contact) +
      (isLastReply
        ? "\n\nЭСКЕРТҮҮ: бул сенин бул кардарга АКЫРКЫ жообуң. Суроосуна кыскача жооп бер жана андан ары менеджер жакында улантаарын айт. Суроо берип бүтүрбө."
        : ""),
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
          await handoff(contact, contactId, reason);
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
  if (isLastReply && !handedOff) {
    await handoff(contact, contactId, `Бот ${maxReplies} жолу жооп берди — андан ары менеджер улантсын`);
    return text;
  }
  if (contact.status === "new") {
    await sql`UPDATE contacts SET status = 'in_progress' WHERE id = ${contactId} AND status = 'new'`;
  }
  return text;
}

/** Диалогду менеджерге өткөрөт: ботту өчүрөт, системалык белги калтырат, Telegram'га кабар берет. */
async function handoff(contact: Contact, contactId: number, reason: string) {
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
}

type Hist = Awaited<ReturnType<typeof getHistory>>;
function messages_(history: Hist) {
  return history
    .filter((m) => m.sender !== "system")
    .map((m) => ({
      role: m.direction === "in" ? ("user" as const) : ("assistant" as const),
      content: m.sender === "manager" ? `[Менеджер жазган] ${m.body}` : m.body || "[бош билдирүү]",
    }));
}

/** Тааныш кардарга бир гана кыска салам жазып, ботту өчүрөт жана менеджерге кабар берет. */
async function greetKnown(contact: Contact, contactId: number, messages: ReturnType<typeof messages_>) {
  const { text: raw } = await generateText({
    model: AI_MODEL,
    instructions: `Сен ${process.env.BUSINESS_NAME ?? "Panurtex"} компаниясынын WhatsApp'тагы жардамчысысың. Бул кардар компанияга тааныш.
Кардарга БИР кыска сүйлөм менен жылуу саламдаш жана менеджер жакында жооп берерин айт. Суроого жооп бербе, баа айтпа, суроо бербе.
Кардар орусча жазса — орусча, англисче жазса — англисче, калган бардык учурда (кыргызча, казакчага окшош текст, үн билдирүү, түшүнүксүз) — КЫРГЫЗЧА жаз. Казакча, өзбекча эч качан жазба. Тилдерди аралаштырба.`,
    messages: messages.slice(-6),
  });
  const text = raw.trim();
  await sql`UPDATE contacts SET ai_enabled = false WHERE id = ${contactId}`;
  await saveMessage({ contactId, direction: "out", sender: "system", body: "Тааныш кардар — бот саламдашып, менеджерге калтырды" });
  if (text) {
    const waId = await sendText(contact.wa_id, text);
    await saveMessage({ contactId, direction: "out", sender: "ai", body: text, waMessageId: waId, status: "sent" });
  }
  const last = messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
  await notifyManagers(
    `👋 <b>Тааныш кардар жазды</b> — бот саламдашты, жоопту сиз бериңиз\n` +
      `👤 ${escapeHtml(contact.name ?? "аты белгисиз")} · +${contact.wa_id}\n💬 ${escapeHtml(last.slice(0, 300))}\n\n` +
      `<a href="https://wa.me/${contact.wa_id}">WhatsApp'та ачуу</a> · <a href="${adminUrl(`/c/${contactId}`)}">Админкада</a>`,
  );
  return text || null;
}
