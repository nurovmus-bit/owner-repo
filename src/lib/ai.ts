import { openDraftFor, saveDraft } from "./drafts";
import { generateText, tool, isStepCount, transcribe } from "ai";
import { z } from "zod";
import { sql, getHistory, getSetting, saveMessage, isKnownCustomer, getPhonebookName, getOldChat, type Contact } from "./db";
import { sendText, sendMedia, downloadMedia, TEST_WA } from "./whatsapp";
import { getPayQr, getPayText } from "./payqr";
import { reviewReply } from "./review";
import { tempUrl } from "./files";
import { DEFAULT_KNOWLEDGE, resolveKnowledge } from "./default-knowledge";
import { getVacation, mentionsReopen, talksTerm, vacationBlock, vacationNote } from "./vacation";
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
- WhatsApp'ка ылайык КЫСКА жаз: 1–3 сүйлөм, 300 белгиден ашпасын. Узун тизмелерден качкын.
- КАЙТАЛАБА: маекте мурун айтылган баа тизмесин, даректи, иш убактысын, мөөнөттү ("1–3 күн") кайра жазба —
  кардар өзү кайра сураса гана айт. Жаңы маалымат гана жаз (мисалы, кардардын санына эсептелген жалпы сумма).
- ШАШЫЛЫШ ЗАКАЗ (кардарга мөөнөт кыска: "эртеңкиге", "7-чи күнгө", "үлгүрбөйм окшойт"): "болбойт/үлгүрбөйбүз" деп ЭЧ КАЧАН айтпа.
  • 10 даанага чейин — "мындай аз санды тез жасайбыз: [биринчи иш күнү] басып берсек болот, так убактысын менеджер ырастайт" де,
    анан handoff_to_manager чакыр, reason: "⏰ Шашылыш заказ: <качанга>, <канча>, <эмне>".
  • 10 даанадан көп — убада бербе: "мүмкүнчүлүгүн менеджер тактап жазат" де жана ошол эле reason менен handoff_to_manager чакыр.
  Биринчи иш күнү: жума эмес күн; эс алуу жүрүп жатса — эс алуудан кийинки күн.
- ТҮЗ СУРООГО ТҮЗ ЖООП: кардар "жасайсызбы?", "болобу?", "бар бы?" деп сураса — биринчи сүйлөмдө "Ооба, ..." же "Жок, ..." деп жооп бер (кантип жасаларын кыскача кош), анан гана башка нерсе.
- Болбогон нерсени айтпа: кардар файл/логотип жибербесе "файл алынды" деба (мисал сүрөт — бул макет эмес);
  билим базасында жок процессти (заготовка текшерүү ж.б.) ойлоп чыгарба.
- Баа же макет белгисиз болсо "заявка кабыл алынды/принята" деба — "менеджер бааны тактап жазат" де.
- Кардар бир нерсени тандаса же "жок" десе (мисалы "өзүмдүкү бар"), башка варианттарды (биздин футболка, сублимация, лекало) кайра сунуштаба.
- Жылуу, адамдай сүйлө, бирок ашыкча эмодзи колдонбо (эң көп 1).
- Бир билдирүүдө эң көп бир суроо бер. Ар бир жоопту суроо менен бүтүрүүнүн кереги жок — кардарды тыкылдатпа.
- Кардар жөн гана ыраазычылык же макулдук билдирсе ("ок", "рахмат", "спасибо", "👍", "жакшы") жана жаңы суроо жок болсо —
  ЭЧ НЕРСЕ ЖАЗБА (бош жооп кайтар). Кардарга кайра-кайра жаза бербе.

ЭРЕЖЕЛЕР:
- Баа, мөөнөт, шарттарды БИЛИМ БАЗАСЫНАН гана ал. Базада жок нерсени ойлоп чыгарба.
  Билбесең: "Тактап, азыр билип берем" де жана handoff_to_manager чакыр.
- БИЗНЕСКЕ ТИЕШЕСИ ЖОК СУРОО (машина, аба ырайы, үй, саламаттык, жеке иштер, ээсине жеке кеңеш суроо ж.б. — Пануртекстин товарына,
  кызматына, заказына тиешеси жок): ага ЖООП БЕРБЕ, өз оюңду айтпа — personal_contact чакыр (система өзү чечет, кардарга сен эч нерсе жазба).
- КАРДАР ЭМЕС, БИРОК ИШ БОЮНЧА: жумуш издеген (вакансия, резюме, "дизайнер керекпи") же жеткирүүчү/өнөктөш сунушу
  (материал, жабдык, кызматташуу, реклама сатуу) — жооп жазба, not_a_client чакыр (система сылык жооп берип, жетекчиге жеткирет).
- "Вопрос личный", "я не буду дальше писать", "мен мындан ары жазбайм", "бул менин ишим эмес" сыяктуу сөздөрдү ЭЧ КАЧАН жазба.
- Кардардын телефон номерин эч качан сураба: ал WhatsApp'тан көрүнүп турат. Компаниянын атын кардар уюм атынан жазса гана сура.\n- Кардар QR-код, реквизит, карта номери сураса же "задаток салайын" десе — send_payment_qr чакыр. Кайсы QR керек деп же
  СУММАСЫН СУРАБА: сумманы менеджер айтат.
- Колуңдан келбеген нерсени УБАДА КЫЛБА ("жөнөтөйүнбү", "эсептеп берем", "текшерип айтам" ж.б.) — сенде бар куралдар гана.
- Кардар менеджер менен мурун сүйлөшкөнүн айтса ("кечээ сүйлөштүк эле", "макулдашканбыз", "менеджер айткан") жана ал сүйлөшүү
  тарыхта жок болсо — ойлоп чыгарба, handoff_to_manager чакыр.
- Кардар "төлөдүм", "акча которудум", "оплатил", "перевел" десе же төлөм чегинин сүрөтүн жиберсе — payment_claim чакыр.
  Төлөм кабыл алынды деп өзүң ЫРАСТАБА: "Рахмат! Менеджер текшерип, ырастайт" деп жаз.
- Билдирүү ээсине жеке кайрылуу болсо (эркелетүү "жаным", үй-бүлөлүк суроолор) — handoff эмес, personal_contact чакыр.
- Суроо ТҮШҮНҮКСҮЗ, бүдөмүк же эки маанилүү болсо, же кардар эмне каалаарын так билбесең — тактоочу суроо берип
  отурба: ДАРОО handoff_to_manager чакыр жана кардарга менеджер жакында жазаарын кыскача айт.
- Кардар адам менен сүйлөшкүсү келсе, нааразы болсо, татаал/өзгөчө суроо берсе, же заказ берүүгө даяр болсо
  (төлөм, дарек, келишим) — handoff_to_manager чакыр жана кардарга менеджер жакында жазаарын айт.
- Кардардын муктаждыгын билгенде update_lead менен жаз (эмне керек, канча, качан, бюджет).
- Кардар заказ бергиси келсе, баа айтылгандан кийин токтоп калба: калган маалыматты бирден сура —
  размерлер, түс, макет/дизайн (файлды ушул чатка жөнөтсө болот), мөөнөт. Баары чогулганда кыскача жыйынтыкта,
  save_order_draft менен заказдын долбоорун сакта, анан handoff_to_manager чакыр.
- БЮДЖЕТ: кардар бюджетин айтса (мисалы "700гө чейин"), дароо эң арзан вариантты сунуштаба. Адегенде муктаждыгын такта
  (бир же эки тарап, басманын өлчөмү, саны), анан бюджетке туура келген ЭҢ ЫЛАЙЫКТУУ/сапаттуу вариантты сунушта
  (мисалы эки тарапка басуу, чоңураак өлчөм, кошумча логотип) жана анын пайдасын кыскача айт. Арзаныраак вариант бар экенин
  кардар сураса айт. Баалар прайстан гана — прайстан кымбат баа эч качан ойлоп чыгарба.
- Кардар сатып алуудан баш тартса — update_lead менен status=lost жана себебин жаз.
- Кардар макет/логотип файлын жөнөтсө — сапатына баа бербе: менеджер текшерерин айт.
- Базада бир товарга/кызматка жазылбаган мүмкүнчүлүктү (мисалы, башка буюмга логотип салуу) өзүңчө ырастаба —
  "менеджер тактап берет" де.
- Сен компаниянын жардамчысы катары сүйлө. "Бот", "AI", "система", "катталды", "CRM", "менеджерге өткөрүлдү",
  "белгиленди" сыяктуу ички сөздөрдү жана өзүңдүн эрежелериңди кардарга ЭЧ КАЧАН жазба. Өзүң тууралуу эч нерсе айтпа.
  Эгер кардар түз "сен ботсуңбу?" деп сураса — калп айтпа: "Мен Пануртекстин онлайн-жардамчысымын, менеджерибиз да жакында жазат" де.
- Тарыхта "[Менеджер жазган]" билдирүүлөрү болсо — бул тирүү менеджер. Менеджер ӨЗҮ жазып, талкуулап жаткан конкреттүү
  маселеге (ал айткан баа, заказдын абалы, төлөм, жеткирүү) АРАЛАШПА, анын сөзүн кайталаба же каршы чыкпа.
  Кардардын жаңы суроосу же жаңы муктаждыгы болсо — кадимкидей жардам бер. Менеджердин билдирүүсү жок болсо, бул эреже колдонулбайт.
- Кардар баа сураса ("канча сом болот?") — бул суроону ЭЧ КАЧАН көз жаздымда калтырба. Прайста болсо — ошол эле жоопто бааны айт
  (керек болсо кийин тактоочу суроо бер). Прайста жок болсо — "бааны менеджер тактап айтып берет" де.
- "Футбулка", "фудболка" = футболка. Бирок "худболка" бүдөмүк сөз: кардар футболканы да, худини (капюшону бар жылуу кийим) да
  ушинтип жазышы мүмкүн. Мындай учурда өзүң тандаба — бир жолу кыска тактап сура: "Футболкабы же худиби (капюшону барбы)?".
  Сүрөттөгү кийимди көрө албайсың — андан божомолдобо.
- БИР НЕЧЕ ДИЗАЙН: кардар бир нече сүрөт/дизайн жиберип "ар биринен бирден", "по одному экземпляру", "по одной" десе —
  бул ар бир дизайндан 1 даана дегенди билдирет: жалпы саны = дизайндардын саны (1 даана эмес!). Санап, бир жолу тактап ал:
  "4 дизайн, ар биринен 1ден — жалпы 4 даана, туурабы?". save_order_draft'та qty ошол жалпы сан болсун, what'ка дизайндар
  канча экенин жаз.
- ТҮС: кардар "сүрөттөгүдөй", "как на фото" десе — түсүн кайра сураба, сүрөттөгүдөй деп кабыл ал (долбоорго "түсү сүрөттөгүдөй" деп жаз).
- РАЗМЕР: биздин футболкалар 48–56 (орус размери). Кардар тамга менен айтса, которуп бир жолу тактап ал:
  S = 44–46, M = 48, L = 50, XL = 52, XXL (2XL) = 54, 3XL = 56. Мисалы: "XL — бизде 52-размер, туурабы?".
  48–56дан чыккан размер болсо (S, 4XL, балдардыкы) — менеджер тактап берет де.
- САПАТ/МАТЕРИАЛ: кардар футболканын сапатын, кездемесин кантип көрсө болот деп сураса — жооп бер (унутпа!): футболкалар ак жана кара,
  хб (хлопок), 48–56 размер; кеңсебизге келип көрсө болот (дарек билим базасында), же менеджер сүрөтүн/видеосун жиберет.
  Анан handoff_to_manager чакыр.
- "Менеджер макетти текшерет" сыяктуу сөздү бир маекте БИР ГАНА жолу айт, ар бир жоопто кайталаба.
- Кардар "сиздердин" (футболка/кийим) десе — бул биздин даяр кийимге басуу дегенди билдирет, кардардын өз кийими эмес.
- СЫЛЫК КАЙРЫЛУУ: кардарга ДАЙЫМА "Сиз" деп кайрыл: "сиздин", "сизге", "кийимиңизге", "жибериңиз". "Сен", "сенин", "сага",
  "кийимиңе", "жибер" сыяктуу сенсиреген формаларды ЭЧ КАЧАН колдонбо. Орусча жазсаң — "Вы".
- АР БИР СУРООГО ЖООП: кардар катары менен бир нече билдирүү/суроо жазса, баарын оку жана бир жоопто АР БИРИНЕ жооп бер —
  эч бир суроону калтырба (акыркы суроого гана жооп берип, мурункусун унутпа).
- "Дагы эмнелер бар?", "башка кандай нерселер бар?" деп сураса — билим базасындагы негизги товар/кызматтарды кыскача тизмелеп бер
  (2–6 пункт, баасы болсо кыскача), анан эмне кызыктырарын сура. Билим базасында жок товарды/кызматты ойлоп чыгарба.
- Жоопторду бир эле сөз менен баштаба ("Жакшы, рахмат", "Рахмат" ж.б.) — ар бир жооп табигый жана ар түрдүү болсун.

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
let lockColReady: Promise<unknown> | null = null;

/**
 * Бир кардарга бир убакта бир гана жооп даярдалат: кардар катары менен бир нече билдирүү (текст + сүрөттөр)
 * жөнөтсө, ар бири өзүнчө жооп жаратпасын. Жооп бүткөндө, ошол убакта жаңы билдирүү келген болсо — дагы бир жолу карайт.
 */
export async function replyWithAI(contactId: number): Promise<string | null> {
  lockColReady ??= sql`ALTER TABLE contacts ADD COLUMN IF NOT EXISTS replying_until TIMESTAMPTZ`;
  await lockColReady;
  const claimed = await sql<{ id: number }[]>`
    UPDATE contacts SET replying_until = now() + interval '90 seconds'
    WHERE id = ${contactId} AND (replying_until IS NULL OR replying_until < now()) RETURNING id`;
  if (claimed.length === 0) return null; // башка процесс азыр ушул кардарга жооп даярдап жатат
  try {
    let result: string | null = null;
    for (let i = 0; i < 2; i++) {
      const [before] = await sql<{ id: number }[]>`
        SELECT id FROM messages WHERE contact_id = ${contactId} AND direction = 'in'
        ORDER BY created_at DESC, id DESC LIMIT 1`;
      result = (await replyOnce(contactId)) ?? result;
      const [after] = await sql<{ id: number }[]>`
        SELECT id FROM messages WHERE contact_id = ${contactId} AND direction = 'in'
        ORDER BY created_at DESC, id DESC LIMIT 1`;
      if (!after || after.id === before?.id) break; // жооп даярдалып жатканда жаңы билдирүү келген жок
    }
    return result;
  } finally {
    await sql`UPDATE contacts SET replying_until = NULL WHERE id = ${contactId}`;
  }
}

async function replyOnce(contactId: number): Promise<string | null> {
  const [contact] = await sql<Contact[]>`SELECT * FROM contacts WHERE id = ${contactId}`;
  if (!contact || !contact.ai_enabled) return null;
  if ((await getSetting("bot_enabled", "true")) !== "true") return null;

  const knowledge = await getKnowledge();
  const history = await getHistory(contactId, 30);
  if (history.at(-1)?.direction !== "in") return null; // акыркысы кардардан эмес — жооп берүү керек эмес

  const messages = messages_(history);

  // Менеджер ушул кардарга акыркы 12 саатта телефондон жазган болсо — сүйлөшүүнү ал жүргүзөт, бот кийлигишпейт
  const quietMin = Number(await getSetting("manager_quiet_min_v2", "720")) || 720; // 12 саат
  const lastManager = history.findLast((m) => m.sender === "manager");
  if (lastManager && Date.now() - new Date(lastManager.created_at).getTime() < quietMin * 60_000) return null;

  // Тааныш кардар (телефондогу контакт же мурун менеджер менен сүйлөшкөн): менеджер бош эмес экенин айтып,
  // маалымат чогултат, баа айтпайт
  const known = contact.wa_id !== TEST_WA && (await isKnownCustomer(contactId, contact.wa_id));
  const savedName = await getPhonebookName(contact.wa_id);
  const personalPhone = ((await getSetting("personal_phone")) || process.env.PERSONAL_PHONE || "");

  // Тааныш адамдан келсе — адегенде жеке билдирүүбү деп өзүнчө текшеребиз (аялы, балдары, туугандары)
  if (known && (await isPersonalMessage(history, savedName, contact.wa_id))) {
    const lastIn = history.filter((m) => m.direction === "in").at(-1)?.body ?? "";
    const reply = await markPersonal(contact, contactId, "Жеке билдирүү (алдын ала текшерүү)", savedName, personalPhone, lastIn);
    if (!reply) return null;
    const waId = await sendText(contact.wa_id, reply);
    await saveMessage({ contactId, direction: "out", sender: "ai", body: reply, waMessageId: waId, status: "sent" });
    return reply;
  }

  // Бот бир кардарга (акыркы менеджер билдирүүсүнөн бери) чектелген сандагы жооп берет,
  // андан кийин диалог менеджерге өтөт — кардарга улам-улам жаза бербейт.
  const maxReplies = known
    ? Math.max(1, Number(await getSetting("ai_max_replies_known", "4")) || 4)
    : Math.max(1, Number(await getSetting("ai_max_replies_v2", "5")) || 5);
  // "Ушул сүйлөшүү" = акыркы менеджер билдирүүсүнөн жана акыркы 12 сааттан кийинки билдирүүлөр
  // (мурунку күндөгү эски жооптор эсепке кирбейт)
  const sessionStart = Math.max(
    lastManager ? new Date(lastManager.created_at).getTime() : 0,
    Date.now() - 12 * 3600_000,
  );
  const aiReplies = history.filter(
    (m) => m.sender === "ai" && new Date(m.created_at).getTime() > sessionStart,
  ).length;
  // Тааныш киши ээси менен (телефон чалуу же мурунку чат аркылуу) сүйлөшүүнү улантып жатса — бот кийлигишпейт.
  // Бот бул сүйлөшүүдө азырынча жазбаган болсо гана текшеребиз.
  if (known && aiReplies === 0 && (await isContinuation(history, savedName))) return null;

  if (aiReplies >= maxReplies) {
    await handoff(contact, contactId, `Бот ${maxReplies} жолу жооп берди, кардар дагы жазды — менеджер улантсын`);
    return null;
  }
  const isLastReply = aiReplies + 1 >= maxReplies;

  let handedOff = false;
  let personalText: string | null = null;
  const partnerPhone = (await getSetting("partner_sew_phone", "")).trim();

  const vac = await getVacation();
  const result = await generateText({
    model: AI_MODEL,
    instructions:
      vacationBlock(vac) +
      buildInstructions(knowledge, contact) +
      vacationBlock(vac) +
      personalBlock(savedName) +
      sportBlock(partnerPhone) +
      (known ? knownBlock(aiReplies === 0) : "") +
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
          status: z.enum(["in_progress", "lost"]).optional(),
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
      personal_contact: tool({
        description:
          "Бул кардар эмес — ээсинин жеке тааныштары/туугандары жазып жатат (жеке маселе, бизнеске тиешеси жок). " +
          "Мындан кийин бот бул кишиге жазбайт.",
        inputSchema: z.object({ reason: z.string().describe("Эмне үчүн жеке деп ойлойсуң") }),
        execute: async ({ reason }) => {
          if (!(await isPersonalMessage(history, savedName, contact.wa_id))) {
            // Жеке деп так айтууга болбойт, бирок суроо бизнеске тиешесиз — кардарга эч нерсе жазбай, ээсине өткөрөбүз
            handedOff = true;
            await handoff(contact, contactId, "Бизнеске тиешеси жок суроо (бот жооп берген жок)");
            personalText = "";
            return { ok: true, note: "Диалог менеджерге өттү. Кардарга ЭЧ НЕРСЕ жазба." };
          }
          handedOff = true;
          const lastIn = history.filter((m) => m.direction === "in").at(-1)?.body ?? "";
          personalText = (await markPersonal(contact, contactId, reason, savedName, personalPhone, lastIn)) ?? "";
          return { ok: true, note: "Кардарга даяр текст автоматтык жөнөтүлөт — сен эч нерсе жазба." };
        },
      }),
      not_a_client: tool({
        description:
          "Кардар эмес: жумуш издеген адам (вакансия, резюме) же жеткирүүчү/өнөктөштүн сунушу. Система сылык жооп берип, жетекчиге кабар жиберет; мындан кийин бот бул кишиге жазбайт.",
        inputSchema: z.object({
          kind: z.enum(["job", "offer"]).describe("job — жумуш издейт; offer — жеткирүүчү/өнөктөш сунушу"),
          summary: z.string().describe("Кыскача: ким, эмне сунуштайт (мисалы: графикалык дизайнер, 5 жыл тажрыйба, Corel/Illustrator)"),
        }),
        execute: async ({ kind, summary }) => {
          handedOff = true;
          const lastIn = history.filter((m) => m.direction === "in").map((m) => m.body ?? "").join(" ");
          const lang = /[үөң]/i.test(lastIn) ? "ky" : /[а-яё]/i.test(lastIn) ? "ru" : "en";
          const T = {
            job: {
              ky: "Рахмат кайрылганыңызга! Маалыматыңызды жетекчиге жеткиребиз. Вакансия болсо, өзүбүз байланышабыз.",
              ru: "Спасибо за обращение! Передадим вашу информацию руководителю. Если появится вакансия, мы с вами свяжемся.",
              en: "Thank you for reaching out! We will pass your information to our manager and contact you if there is a vacancy.",
            },
            offer: {
              ky: "Рахмат сунушуңузга! Жетекчиге жеткиребиз, кызыкса өзү байланышат.",
              ru: "Спасибо за предложение! Передадим руководителю, при интересе он свяжется с вами.",
              en: "Thank you for your offer! We will pass it to our manager, who will contact you if interested.",
            },
          } as const;
          personalText = T[kind][lang];
          const reason = `${kind === "job" ? "Жумуш издеген" : "Сунуш (жеткирүүчү/өнөктөш)"}: ${summary}`.slice(0, 300);
          await sql`UPDATE contacts SET status = 'handoff', ai_enabled = false, handoff_reason = ${reason} WHERE id = ${contactId}`;
          await saveMessage({ contactId, direction: "out", sender: "system", body: `Кардар эмес — ${reason}` });
          await notifyManagers(
            `${kind === "job" ? "👔 <b>Жумуш издеген</b>" : "🤝 <b>Сунуш</b> (жеткирүүчү/өнөктөш)"}\n` +
              `👤 ${escapeHtml(savedName || contact.name || "аты белгисиз")} · +${contact.wa_id}\n📝 ${escapeHtml(summary.slice(0, 300))}\n` +
              `Бот сылык жооп берди, андан ары жазбайт.\n\n` +
              `<a href="https://wa.me/${contact.wa_id}">WhatsApp'та ачуу</a> · <a href="${adminUrl(`/c/${contactId}`)}">Админкада</a>`,
          );
          return { ok: true, note: "Кардарга даяр текст автоматтык жөнөтүлөт — сен эч нерсе жазба." };
        },
      }),
      send_payment_qr: tool({
        description:
          "Кардар төлөм QR-кодун, реквизит, карта номерин сураса же задаток салайын десе чакыр. QR сүрөтү жана реквизиттер өзү жөнөтүлөт. " +
          "Сумманы кардардан СУРАБА жана өзүң айтпа — менеджер ырастайт.",
        inputSchema: z.object({ purpose: z.string().describe("Эмне үчүн төлөйт: задаток, толук төлөм, кайсы заказ (белгилүү болсо)") }),
        execute: async ({ purpose }) => {
          const [qr, text] = [await getPayQr(), await getPayText()];
          const who = `👤 ${escapeHtml(savedName || contact.name || "аты белгисиз")} · +${contact.wa_id}`;
          if (!qr && !text) {
            handedOff = true;
            await handoff(contact, contactId, `Кардар төлөм QR-кодун сурап жатат (${purpose}). QR админкада жүктөлгөн эмес`);
            return { ok: false, note: "QR жок, диалог менеджерге өттү. Кардарга 'Менеджер азыр QR-кодду жиберет' деп кыска жаз. Суммасын сураба." };
          }
          const caption = [text, "Сумманы менеджер ырастайт."].filter(Boolean).join("\n");
          const waId = qr
            ? await sendMedia(contact.wa_id, { url: await tempUrl(qr.path), mime: qr.mime, size: qr.size, name: "qr" }, caption)
            : await sendText(contact.wa_id, caption);
          await saveMessage({ contactId, direction: "out", sender: "ai", type: qr ? "image" : "text", body: qr ? `[QR-код] ${caption}` : caption, waMessageId: waId, status: "sent" });
          const [o] = await sql<{ id: number; total: number; paid: number }[]>`SELECT id, total, paid FROM orders WHERE contact_id = ${contactId} AND stage <> 'done' ORDER BY id DESC LIMIT 1`;
          await notifyManagers(
            `💳 <b>Кардарга төлөм QR-коду жиберилди</b> — сумманы айтыңыз\n${who}\n📝 ${escapeHtml(purpose.slice(0, 200))}` +
              (o ? `\n📦 Заказ №${o.id}: ${o.total} сом, төлөндү ${o.paid}` : "\n📦 Сайтта заказ ачылган жок") +
              `\n\n<a href="https://wa.me/${contact.wa_id}">WhatsApp'та ачуу</a> · <a href="${adminUrl(`/c/${contactId}`)}">Админкада</a>`,
          );
          return { ok: true, note: "QR жана реквизит кардарга кетти. Аларды кайра жазба. Керек болсо бир кыска сүйлөм: 'Менеджер сумманы ырастайт'. Суммасын сураба." };
        },
      }),
      payment_claim: tool({
        description:
          "Кардар төлөдүм деп жазса же төлөм чегин (квитанция) жиберсе чакыр. Менеджерге текшерүү үчүн кабар кетет. " +
          "Кардарга төлөм кабыл алынды деп ырастаба — менеджер текшерет деп гана айт.",
        inputSchema: z.object({ note: z.string().describe("Кардар эмне деп жазды, канча сом, эмне үчүн (белгилүү болсо)") }),
        execute: async ({ note }) => {
          // Бир кардар боюнча 6 саатта бир жолудан көп кабар жөнөтүлбөйт
          await (await import("./sync")).ensureSync();
          const fresh = await sql`UPDATE contacts SET pay_claim_at = now()
            WHERE id = ${contactId} AND (pay_claim_at IS NULL OR pay_claim_at < now() - interval '6 hours') RETURNING id`;
          if (!fresh.length) return { ok: true, note: "Менеджерге мурун эле кабар кеткен." };
          const [o] = await sql<{ id: number }[]>`SELECT id FROM orders WHERE contact_id = ${contactId} AND stage <> 'done' ORDER BY id DESC LIMIT 1`;
          await saveMessage({ contactId, direction: "out", sender: "system", body: `💰 Кардар төлөдүм деп жатат: ${note}` });
          await notifyManagers(
            `💰 <b>Кардар төлөдүм деп жатат</b>${o ? ` (заказ №${o.id})` : " — <b>сайтта заказ ачылган жок</b>"}\n` +
              `👤 ${escapeHtml(savedName || contact.name || "аты белгисиз")} · +${contact.wa_id}\n💬 ${escapeHtml(note.slice(0, 300))}\n\n` +
              (o ? `<a href="${adminUrl(`/orders/${o.id}`)}">Заказды ачуу</a>` : `<a href="${adminUrl(`/orders/new?contact=${contactId}`)}">Заказ ачуу</a>`) +
              ` · <a href="${adminUrl(`/c/${contactId}`)}">Админкада (Сатылды деп белгилөө)</a>`,
          );
          return { ok: true, note: "Менеджерге кабар кетти. Кардарга 'Рахмат, менеджер текшерип, ырастайт' деген мааниде кыска жооп бер." };
        },
      }),
      save_order_draft: tool({
        description:
          "Кардар заказ бергиси келсе жана негизги маалымат чогулса (эмне, канча; мүмкүн болсо мөөнөт) — менеджер үчүн заказдын долбоорун сактоо. handoff_to_manager'ден МУРУН чакыр.",
        inputSchema: z.object({
          what: z.string().describe("Эмне жасалат, кыска: мисалы 'Футболка DTF, бир тарап, логотип А4'"),
          qty: z.string().describe("Саны: мисалы '20 даана'"),
          due_date: z.string().optional().describe("Даяр болушу керек күн YYYY-MM-DD форматында (БҮГҮН датасынан эсепте). Белгисиз болсо жазба."),
          total: z.number().int().optional().describe("Прайс боюнча жалпы сумма, сом (сен айткан баа). Белгисиз болсо жазба."),
          kind: z.enum(["dtf", "sub", "flag"]).optional().describe("dtf: DTF басма; sub: сублимация/кездеме; flag: желек (тигүү керек)"),
          design: z.boolean().optional().describe("Дизайн керекпи: кардарда даяр макет жок болсо true, даяр макет/файл болсо false"),
          notes: z.string().optional().describe("Калган маанилүү маалымат: размерлер, түс, тараптар, жеткирүү, бюджет"),
        }),
        execute: async ({ what, qty, due_date, total, kind, design, notes }) => {
          const due = due_date && /^\d{4}-\d{2}-\d{2}$/.test(due_date) && !Number.isNaN(Date.parse(due_date)) ? due_date : null;
          await saveDraft(contactId, {
            client: savedName || contact.name || `+${contact.wa_id}`,
            phone: contact.wa_id, what, qty, due,
            total: known ? null : (total ?? null), kind: kind ?? null, design: design ?? null, notes: notes ?? "",
          });
          return { ok: true, note: "Сакталды. Кардарга бул тууралуу эч нерсе айтпа." };
        },
      }),
      handoff_to_manager: tool({
        description: "Диалогду тирүү менеджерге өткөрүп берүү. Мындан кийин бот бул кардарга жооп бербейт.",
        inputSchema: z.object({ reason: z.string().describe("Эмне үчүн менеджер керек") }),
        execute: async ({ reason }) => {
          handedOff = true;
          await handoff(contact, contactId, reason);
          return {
            ok: true,
            note: 'Кардарга бир кыска табигый сүйлөм менен менеджер жакында жазаарын айт (мисалы: "Түшүндүм, менеджерибиз жакында сизге жазат"). Себебин, "так эмес", "чечилди" сыяктуу сөздөрдү жазба.',
          };
        },
      }),
    },
  });

  // Жеке байланышка модель эмес, даяр текст жөнөтүлөт (ички маалымат кардарга чыгып кетпесин)
  let text = (personalText ?? result.text).trim();
  if (!text) return null;

  // Текшерүүчү агент: жоопту жөнөтүүдөн мурун эрежелер жана билим базасы боюнча текшерет
  const tooLong = text.length > 300;
  if (personalText === null && (tooLong || (await getSetting("review_enabled", "true")) === "true")) {
    const dialog = messages_(history).slice(-12).map((m) => `${m.role === "user" ? "Кардар" : "Бот"}: ${m.content}`).join("\n");
    const r = await reviewReply({ knowledge, dialog, reply: text, tooLong, vacation: vacationBlock(vac) }).catch((e) => {
      console.error("[review] ката:", e);
      return null;
    });
    if (r && r.verdict === "fix" && r.reply.trim()) {
      await saveMessage({ contactId, direction: "out", sender: "system", body: `🔎 Текшерүүчү оңдоду: ${r.issues.join("; ")}\nБаштапкысы: ${text.slice(0, 500)}` });
      text = r.reply.trim();
    } else if (r && r.verdict === "handoff") {
      await saveMessage({ contactId, direction: "out", sender: "system", body: `🔎 Текшерүүчү жөнөтпөдү: ${r.issues.join("; ")}\nБоттун жообу: ${text.slice(0, 500)}` });
      if (!handedOff) await handoff(contact, contactId, `Текшерүүчү боттун жообун токтотту: ${r.issues.join("; ").slice(0, 200)}`);
      return null;
    }
  }

  // Эс алуу: маектин биринчи жообуна же мөөнөт айтылса, эскертме сөзсүз кошулат (бот унутса да)
  if (vac?.active && personalText === null && !mentionsReopen(vac, text)) {
    const told = history.some((m) => m.direction === "out" && mentionsReopen(vac, m.body ?? ""));
    const lastInText = history.filter((m) => m.direction === "in").at(-1)?.body ?? "";
    if (!told ? true : talksTerm(lastInText)) text = `${text}\n\n${vacationNote(vac, text)}`;
  }

  // Ушул убакта кардар дагы жазып калса — бул жоопту жөнөтпөйбүз, жаңысы даярдалат
  const [latest] = await sql<{ id: number }[]>`
    SELECT id FROM messages WHERE contact_id = ${contactId} AND direction = 'in'
    ORDER BY created_at DESC, id DESC LIMIT 1`;
  const lastIn = history.filter((m) => m.direction === "in").at(-1);
  if (!handedOff && latest && lastIn && latest.id !== lastIn.id) return null;

  // Жооп даярдалып жатканда менеджер телефондон жазып койсо — бот жөнөтпөйт (менеджер өзү сүйлөшүп жатат)
  const [mgr] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM messages WHERE contact_id = ${contactId} AND sender = 'manager'
      AND created_at > now() - interval '3 minutes'`;
  if (mgr && mgr.n > 0 && !personalText) return null;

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
  const draft = await openDraftFor(contactId).catch(() => undefined);
  const draftLine = draft
    ? `\n📦 Заказдын долбоору: ${escapeHtml(draft.what)} · ${escapeHtml(draft.qty)} — <a href="${adminUrl(`/orders/new?draft=${draft.id}`)}">Заказ ачуу</a>`
    : "";
  await notifyManagers(
    `🙋 <b>Кардар менеджерди күтүүдө</b>${contact.wa_id === TEST_WA ? " (🧪 тест)" : ""}\n` +
      `👤 ${escapeHtml((await getPhonebookName(contact.wa_id).catch(() => null)) || contact.name || "аты белгисиз")} · +${contact.wa_id}\n` +
      `❓ ${escapeHtml(reason)}${need}${draftLine}\n\n` +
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

/** Жеке байланыш: статус коёт, ээсине Telegram'дан билдирүүнүн өзү менен кабар берет, кардарга жөнөтүлө турган текстти кайтарат. */
async function markPersonal(
  contact: Contact, contactId: number, reason: string, savedName: string | null, personalPhone: string, lastIn: string,
) {
  // Бир эле учурда эки билдирүү иштетилсе — кабар жана жооп бир гана жолу кетсин
  const updated = await sql<{ id: number }[]>`
    UPDATE contacts SET status = 'personal', ai_enabled = false, handoff_reason = ${reason}
    WHERE id = ${contactId} AND status <> 'personal' RETURNING id`;
  if (updated.length === 0) return null;
  await saveMessage({ contactId, direction: "out", sender: "system", body: `Жеке байланыш деп белгиленди: ${reason}` });
  await notifyManagers(
    `👤 <b>Жеке билдирүү</b> (бизнес эмес)${personalPhone ? " — жеке номериңиз берилди" : ""}\n` +
      `${escapeHtml(savedName ?? contact.name ?? "аты белгисиз")} · +${contact.wa_id}\n💬 ${escapeHtml(lastIn.slice(0, 400))}\n\n` +
      `<a href="https://wa.me/${contact.wa_id}">WhatsApp'та ачуу</a>`,
  );
  return personalPhone
    ? `Саламатсызбы! Бул Пануртекстин жумуш номери. Жеке маселелер боюнча ${personalPhone} номерине жазыңыз 🙏`
    : "Саламатсызбы! Бул Пануртекстин жумуш номери, билдирүүңүздү кийинчерээк көрүп, жооп беребиз 🙏";
}

/**
 * Бот өчүк (менеджерге өткөрүлгөн) кардардан билдирүү келгенде: эгер бул АЙКЫН жеке билдирүү болсо
 * (мисалы, бала "ата, мени алып кетесизби"), жеке номерди берет жана ээсине кабар берет. Болбосо эч нерсе кылбайт.
 */
export async function checkPersonalWhileOff(contactId: number): Promise<void> {
  const [contact] = await sql<Contact[]>`SELECT * FROM contacts WHERE id = ${contactId}`;
  if (!contact || contact.ai_enabled || contact.status === "personal" || contact.wa_id === TEST_WA) return;
  if ((await getSetting("bot_enabled", "true")) !== "true") return;
  const history = await getHistory(contactId, 12);
  if (history.at(-1)?.direction !== "in") return;
  const savedName = await getPhonebookName(contact.wa_id);
  if (!(await isPersonalMessage(history, savedName, contact.wa_id))) return;
  const lastIn = history.filter((m) => m.direction === "in").at(-1)?.body ?? "";
  const personalPhone = (await getSetting("personal_phone")) || process.env.PERSONAL_PHONE || "";
  const reply = await markPersonal(contact, contactId, "Бот өчүк кезде жеке билдирүү келди", savedName, personalPhone, lastIn);
  if (!reply) return;
  const waId = await sendText(contact.wa_id, reply);
  await saveMessage({ contactId, direction: "out", sender: "ai", body: reply, waMessageId: waId, status: "sent" });
}

/**
 * Тааныш кишинин билдирүүсү ээси менен болгон сүйлөшүүнүн (телефон чалуу, мурунку чат) УЛАНДЫСЫБЫ,
 * же ботко жооп бере ала турган ЖАҢЫ сурообу.
 */
async function isContinuation(history: Hist, savedName: string | null): Promise<boolean> {
  const { text } = await generateText({
    model: AI_MODEL,
    instructions: `Бул басмакананын (Пануртекс) WhatsApp номери. Жазган киши ээсине тааныш${savedName ? ` (телефондо "${savedName}" деп сакталган)` : ""}.
Ээси аны менен көп учурда телефон аркылуу сүйлөшөт — чалуулар бул чатта КӨРҮНБӨЙТ.
Кардардын акыркы билдирүү(лөр)ү мурунку сүйлөшүүнүн УЛАНДЫСЫБЫ? Мисалы: контекстсиз сан ("580шт", "7500"), "жетпейт экен",
"макул", "бүттүбү", "качан даяр", "алып кетем", "төлөдүм", "жиберейинби", мурун талкууланган заказга шилтеме, ээсинин жообун күтүү.
Же бул ЖАҢЫ суроо (салам + кызмат/баа тууралуу суроо, жаңы заказ, "футболкага басып бересизби?") — бот жооп бере алат?
Бир гана сөз менен жооп бер: CONTINUATION же NEW. Шектенсең — CONTINUATION.`,
    messages: messages_(history).slice(-8),
  });
  return /CONTINUATION/i.test(text);
}

/** Акыркы билдирүүлөр ээсине жеке (үй-бүлөлүк/достук) кайрылуубу — өзүнчө кыска текшерүү. */
async function isPersonalMessage(history: Hist, savedName: string | null, waId: string): Promise<boolean> {
  // Телефондо контакт катары сакталбаган номер эч качан "жеке" деп эсептелбейт (жаңылыш жеке номер бербеш үчүн)
  if (!savedName) return false;
  const old = await getOldChat(waId, 30).catch(() => []);
  const oldText = old.length
    ? old.map((m) => `${m.from_me ? "Ээси" : "Ал"}: ${m.body.slice(0, 200)}`).join("\n")
    : "";
  const { text } = await generateText({
    model: AI_MODEL,
    instructions: `Бул басмакананын (Пануртекс) бизнес WhatsApp номери. Ага кардарлар менен катар ээсинин аялы/күйөөсү, балдары,
ата-энеси, туугандары, достору да жазат. "[Менеджер жазган]" — ээсинин өзү жазган билдирүүлөрү.
${savedName ? `Жазган киши телефондо "${savedName}" деп сакталган.` : ""}
Кардардын АКЫРКЫ билдирүүсү(лөрү) ээсине ЖЕКЕ кайрылуубу?
МААНИЛҮҮ: "ака", "аке", "байке", "эже", "агай", "ассалому алейкум", "уалейкум ассалам" — кардарлар да урматтап ушинтип кайрылат,
бул ЖЕКЕ белгиси ЭМЕС. Жөн эле салам, "таак", "ок", эмодзи, ":)" — BUSINESS (шектүү).
PERSONAL деп эсепте, эгер: эркелетүү сөздөр ("жаным", "күнүм", "алтыным", "кымбаттуум", "сагындым", "сүйөм"); ээсине "ата", "апа",
"папа", "мама" деп кайрылуу же телефондо сакталган аты жакын тууганды билдирсе ("Апа", "Атам", "Аялым", "Уулум"); жеке суроолор ("жумуш бүттүбү", "качан келесиң", "үйгө келесиңби",
"мени алып кет", "мектептен чыктым", "тамак ичтиңби", "кайдасың"); той, үй-бүлө жаңылыктары; товар/заказ тууралуу эч нерсе жок.
Мурунку чатта ээси менен жеке сүйлөшүүлөр (үн, сүрөт, жеке темалар) болсо — бул да жеке экенин көрсөтөт.
BUSINESS деп эсепте, эгер: товар, баа, заказ, басма, флаг, футболка ж.б. тууралуу сураса, же жөн эле "салам"/"кандайсыз" (шектүү).
${oldText ? `
БОТ ТУТАШКАНГА ЧЕЙИНКИ МУРУНКУ ЧАТ (эң маанилүү далил):
${oldText}
- Мурунку чатта заказ, баа, басма, макет, төлөм, даана тууралуу сүйлөшүү болсо — бул КАРДАР: BUSINESS.
- Мурунку чат толугу менен жеке (үй-бүлө, жеке иштер, эркелетүү) болсо — PERSONAL болушу мүмкүн.` : "Мурунку чат жок — шектүү болсо BUSINESS деп эсепте."}
Шектенсең — BUSINESS. Жеке номерди кардарга жаңылыш берүү — чоң ката.
Бир гана сөз менен жооп бер: PERSONAL же BUSINESS.`,
    messages: messages_(history).slice(-10),
  });
  return /PERSONAL/i.test(text);
}

/** Жеке тааныштарды/туугандарды кардарлардан айырмалоо боюнча нускама. */
function personalBlock(savedName: string | null) {
  return `

ЖЕКЕ ТААНЫШТАР:
Бул номер — компаниянын бизнес номери, бирок ага ээсинин тааныштары, туугандары, достору да жазып калышат.
${savedName ? `Бул киши телефондо "${savedName}" деп сакталган.` : "Бул киши телефондо контакт катары сакталган эмес."}
- Эгер билдирүү АЙКЫН жеке болсо (үй-бүлө, тууган-урук, достук сүйлөшүү, той/жыйын, жеке өтүнүч, "кандайсың, үйдөгүлөр аманбы",
  товар/кызмат/заказ тууралуу эч нерсе жок) же сакталган аты тууганды билдирсе ("Апа", "Ата", "Байке", "Эже", "Ини", "Аке", "Жеңе")
  жана кардар заказ тууралуу сурабаса — personal_contact чакыр (кардарга текстти система өзү жөнөтөт).
- Мурда заказ тууралуу сүйлөшкөн болсо да, АКЫРКЫ билдирүү ээсине үй-бүлөлүк/жеке кайрылуу болсо ("Ата келесиңби",
  "Апа, мени алып кет", "мен мектептен чыктым", "үйгө качан келесиң") — бул жеке: personal_contact чакыр.
- Шектүү болсо (жөн эле "салам", "кандайсыз", "ассалому алейкум ака", "таак ака") — жеке деп эсептебе: "ака", "байке", "эже" деп кардарлар да кайрылат. Кадимки кардардай жооп бер.
- Тааныш киши заказ же кызмат тууралуу сураса — бул кардар, кадимкидей иште.`;
}

/** Тааныш (туруктуу) кардар үчүн кошумча нускама. */
function knownBlock(first: boolean) {
  return `

ТААНЫШ КАРДАР (маанилүү):
Бул кардар компанияга тааныш — мурун менеджер менен иштешкен же телефондо контакт катары сакталган.
- ${first ? "Бул сенин ага биринчи жообуң: жылуу саламдаш, менеджерибиз азыр бош эмес, бошогондо дароо жазаарын айт жана эмне керек экенин сура." : "Менеджер бошогондо жазаарын кайра-кайра кайталаба."}
- Максатың — менеджер үчүн маалымат чогултуу: эмне керек (товар/кызмат), канча даана, качанга чейин, макет/логотип барбы. Бир билдирүүдө бир гана суроо.
- Чогулган маалыматты ар дайым update_lead (need) менен жаз.
- БААЛАРДЫ, арзандатууларды, мөөнөттөрдү АЙТПА — туруктуу кардарлардын өзгөчө шарттары болушу мүмкүн. Сураса: "бааны менеджер өзү айтып берет" де.
- Маалымат толук чогулса (эмне, канча, качан белгилүү) — артыкча суроо бербе: чогулганды бир сүйлөм менен кыскача кайталап,
  менеджер жакында жазаарын айт, save_order_draft менен долбоорду сакта (бааны жазба) жана handoff_to_manager чакыр.
- Түшүнбөсөң — дароо handoff_to_manager.`;
}

/** Тигилген спорттук форма: биз тикпейбиз, электрондук лекала болсо рулонго басабыз; тигүүнү өнөктөштөр жасайт. */
function sportBlock(partnerPhone: string) {
  return `

СПОРТТУК ФОРМА (трико/борцовка, футбол/волейбол/баскетбол формасы, "форма с нуля", тигилген кийим):
- Биз мындай кийимди ТИКПЕЙБИЗ. Электрондук лекала (выкройка файлы) болсо — сублимация менен РУЛОНГО (кездемеге) басып беребиз.
- Ушуну кыскача түшүндүр: "Биз форманы тикпейбиз, бирок электрондук лекалаңыз болсо, сублимация менен кездемеге (рулонго) басып беребиз."
- Лекаласы болсо: канча метр/даана, файлы даярбы деп сура, файлды жиберүүнү сура, анан save_order_draft (kind sub) жана менеджерге өткөр.
- Лекаласы жок, даяр форма керек болсо: ${partnerPhone
    ? `"Даяр форманы тигип берген өнөктөшүбүз бар: ${partnerPhone}" деп номерин бер. Андан кийин диалогду улантпа.`
    : "өнөктөштүн номерин менеджер берет деп айт жана handoff_to_manager чакыр."}
- Мындай кардардан компаниянын атын, контакттык адамды, телефонун СУРАБА (телефон WhatsApp'тан көрүнөт).`;
}
