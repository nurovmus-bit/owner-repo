import { sql, upsertContact, saveMessage, getSetting, setSetting, addKnown, removeKnown, addOldChat } from "./db";
import { notifyManagers, escapeHtml, adminUrl } from "./telegram";
import { TEST_WA } from "./whatsapp";
import { markReadWithTyping, type InboundEvent } from "./whatsapp";
import { storeInbound } from "./files";
import { clientSays, handleClientAction, handleStaffMessage, markMsgFailed, staffByPhone } from "./orders";
import { replyWithAI, transcribeVoice, checkPersonalWhileOff } from "./ai";

const DEBOUNCE_MS = Number(process.env.REPLY_DEBOUNCE_MS ?? 10000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Webhookтан (же тест-чаттан) келген окуяларды иштетет. */
export async function handleEvents(events: InboundEvent[]) {
  const toReply = new Set<number>();
  const toCheckPersonal = new Set<number>();
  await migrateOnce().catch((err) => console.error("Миграция катасы:", err));
  await addKnowledgeOnce().catch((err) => console.error("Билим базасы катасы:", err));
  await addKnowledgeOnce2().catch((err) => console.error("Билим базасы катасы:", err));
  await addKnowledgeOnce3().catch((err) => console.error("Билим базасы катасы:", err));

  for (const e of events) {
    try {
      if (e.kind === "status") {
        await sql`UPDATE messages SET status = ${e.status} WHERE wa_message_id = ${e.messageId}`;
        if (e.status === "failed") await markMsgFailed(e.messageId);
        continue;
      }

      if (e.kind === "history") {
        await addOldChat(e.rows);
        continue;
      }

      if (e.kind === "known") {
        if (e.remove) await removeKnown(e.waId);
        else await addKnown(e.waId, e.name);
        continue;
      }

      if (e.kind === "echo") {
        // Менеджер телефондогу WhatsApp Business колдонмосунан өзү жазды. Бот өчпөйт: менеджер жандуу
        // сүйлөшүп жатканда (manager_quiet_min) унчукпайт, андан кийин менеджердин темасына аралашпай улантат.
        // Бот менеджерге өткөргөн (handoff) кардар болсо — менеджер жооп берди, бот кайра күйөт.
        const c = await upsertContact(e.waId);
        const saved = await saveMessage({
          contactId: c.id, direction: "out", sender: "manager", body: e.text, waMessageId: e.messageId, status: "sent",
        });
        if (saved) {
          await sql`UPDATE contacts SET ai_enabled = true, status = 'in_progress'
                    WHERE id = ${c.id} AND status = 'handoff'`;
        }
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
      } else if (e.type === "document") {
        body = `📎 [файл] ${e.fileName ?? ""} ${e.text}`.replace(/\s+/g, " ").trim();
      }
      const saved = await saveMessage({
        contactId: c.id, direction: "in", sender: "customer", type: e.type, body, waMessageId: e.messageId,
      });
      if (!saved) continue; // дубликат webhook
      let fileId: number | undefined;
      if ((e.type === "image" || e.type === "document") && e.mediaId && c.status !== "personal") {
        try {
          fileId = await storeInbound({ contactId: c.id, messageId: saved.id, mediaId: e.mediaId, name: e.fileName });
        } catch (err) {
          console.error("Файлды сактоо катасы:", err);
          await saveMessage({ contactId: c.id, direction: "out", sender: "system", body: "⚠ Файл сакталган жок, телефондогу WhatsApp'тан караңыз" });
        }
      }
      // Макет боюнча кардардын баскычы же оңдоосу
      if (e.action && (await handleClientAction(c, e.action))) continue;
      if (await clientSays(c, body, fileId)) continue;
      // Цехтин кызматкери — кардар эмес: AI жооп бербейт, баскычтары заказдарды жылдырат
      const staff = await staffByPhone(e.waId);
      if (staff) {
        await handleStaffMessage(staff, { action: e.action, replyTo: e.replyTo, fileId, text: e.type === "other" ? "" : e.type === "text" || e.type === "audio" ? body : e.text });
        continue;
      }
      await notifyIfFirst(c.id, c.wa_id, c.name ?? e.name ?? null, body);
      await markReadWithTyping(e.messageId);
      if (c.ai_enabled) toReply.add(c.id);
      else if (c.status === "handoff") toCheckPersonal.add(c.id);
    } catch (err) {
      console.error("Окуяны иштетүү катасы:", err, e);
    }
  }

  if (toReply.size === 0 && toCheckPersonal.size === 0) return;
  // Кардар катары менен бир нече билдирүү жазса, баарын чогултуп бир жолу жооп беребиз
  await sleep(DEBOUNCE_MS);
  await Promise.all([
    ...[...toReply].map((id) =>
      replyWithAI(id).catch((err) => console.error(`AI жооп катасы (contact ${id}):`, err)),
    ),
    ...[...toCheckPersonal].map((id) =>
      checkPersonalWhileOff(id).catch((err) => console.error(`Жеке текшерүү катасы (contact ${id}):`, err)),
    ),
  ]);
}

/** Жаңы кардардын биринчи билдирүүсү келгенде менеджерге Telegram'дан кабар берет. */
async function notifyIfFirst(contactId: number, waId: string, name: string | null, body: string) {
  if (waId === TEST_WA) return;
  if ((await getSetting("tg_notify_new", "false")) !== "true") return;
  const [{ n }] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM messages WHERE contact_id = ${contactId} AND direction = 'in'`;
  if (n !== 1) return;
  await notifyManagers(
    `🆕 <b>Жаңы кардар</b>\n👤 ${escapeHtml(name ?? "аты белгисиз")} · +${waId}\n💬 ${escapeHtml(body.slice(0, 300))}\n\n` +
      `<a href="${adminUrl(`/c/${contactId}`)}">Админкада ачуу</a>`,
  );
}

/**
 * Бир жолку оңдоо: эски эрежелер боюнча (менеджер телефондон жазганда же тааныш кардарга саламдашканда)
 * өчүп калган ботту кайра күйгүзөт. Жеке байланыштар өчүк бойдон калат.
 */
async function migrateOnce() {
  if ((await getSetting("migr_reenable_bots_v1")) === "done") return;
  await sql`UPDATE contacts SET ai_enabled = true,
              status = CASE WHEN status = 'handoff' THEN 'in_progress' ELSE status END
            WHERE ai_enabled = false AND status <> 'personal'`;
  await setSetting("migr_reenable_bots_v1", "done");
}

/** Менеджер чатта айткан баа билим базасына бир жолу кошулат. */
async function addKnowledgeOnce() {
  if ((await getSetting("migr_knowledge_tshirt_v1")) === "done") return;
  const k = await getSetting("knowledge", "");
  const add = "\n\nДАЯР ФУТБОЛКА + ПРИНТ (биздин футболка): ак жана кара түстө, размерлер 48–56. Баасы принти менен 500 сом/даана. " +
    "Бул размерлерден башка (мисалы балдардын размери, 3XL жана андан чоң) болобу — менеджер тактап берет.";
  if (!k.includes("ДАЯР ФУТБОЛКА + ПРИНТ")) await setSetting("knowledge", k + add);
  await setSetting("migr_knowledge_tshirt_v1", "done");
}

async function addKnowledgeOnce2() {
  if ((await getSetting("migr_knowledge_hoodie_v1")) === "done") return;
  const k = await getSetting("knowledge", "");
  const add = "\n\nХУДИ / ТОЛСТОВКА: бизде даяр худи жана толстовка азырынча ЖОК (сатпайбыз). Кардар өз худисин/толстовкасын алып келсе — " +
    "басып беребиз, басуу баасы 150–300 сом (сүрөттүн өлчөмүнө жараша, так бааны менеджер айтат).\n" +
    "ДАРЕГИБИЗ: Бишкек, Иманалы Айдарбеков көчөсү, 182.";
  if (!k.includes("ХУДИ / ТОЛСТОВКА")) await setSetting("knowledge", k + add);
  await setSetting("migr_knowledge_hoodie_v1", "done");
}

async function addKnowledgeOnce3() {
  if ((await getSetting("migr_knowledge_tshirt_quality_v1")) === "done") return;
  const k = await getSetting("knowledge", "");
  const add = "\n\nФУТБОЛКАНЫН САПАТЫ: биздин футболкалар хб (хлопок), ак жана кара, 48–56 размер " +
    "(S≈44–46, M=48, L=50, XL=52, XXL=54, 3XL=56). Сапатын көрүү үчүн кеңсебизге келсе болот, же менеджер сүрөтүн/видеосун жиберет.";
  if (!k.includes("ФУТБОЛКАНЫН САПАТЫ")) await setSetting("knowledge", k + add);
  await setSetting("migr_knowledge_tshirt_quality_v1", "done");
}
