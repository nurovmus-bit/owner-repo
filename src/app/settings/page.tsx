import { getSetting } from "@/lib/db";
import { getVacation } from "@/lib/vacation";
import { getKnowledge, AI_MODEL } from "@/lib/ai";
import { saveIntegrations, saveKnowledge } from "@/app/actions";
import { getPayQr, getPayText } from "@/lib/payqr";
import { keyPrints } from "@/lib/sync";

export const dynamic = "force-dynamic";

export default async function Settings({ searchParams }: { searchParams: Promise<{ qr?: string; int?: string }> }) {
  const { qr: qrMsg, int: intMsg } = await searchParams;
  const [payQr, payText] = [await getPayQr(), await getPayText()];
  const prints = await keyPrints();
  const knowledge = await getKnowledge();
  const enabled = (await getSetting("bot_enabled", "true")) === "true";
  const [tamgaSet, nbSet, nbUrl] = [!!(await getSetting("tamga_token")), !!(await getSetting("notebook_token")), await getSetting("notebook_url")];
  const dueHour = await getSetting("due_hour", "18");
  const [vacFrom, vacTo] = [await getSetting("vacation_from", ""), await getSetting("vacation_to", "")];
  const vac = await getVacation();
  const partnerPhone = await getSetting("partner_sew_phone", "");
  const [filmCost, paperCost] = [await getSetting("film_cost_m", ""), await getSetting("paper_cost_m", "")];
  const reviewOn = (await getSetting("review_enabled", "true")) === "true";
  const reportOn = (await getSetting("daily_report_enabled", "true")) === "true";
  const personalPhone = ((await getSetting("personal_phone")) || process.env.PERSONAL_PHONE || "");
  return (
    <div className="h-full overflow-y-auto p-8 max-w-4xl">
      <h1 className="text-2xl font-bold">Билим базасы</h1>
      <p className="text-slate-500 mt-1 mb-6">
        AI-менеджер кардарларга ушул маалыматтын негизинде гана жооп берет: баалар, товарлар, жеткирүү, төлөм, FAQ.
        Канчалык так жазсаңыз, бот ошончолук жакшы сатат.
      </p>
      <form action={saveKnowledge} className="space-y-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="bot_enabled" defaultChecked={enabled} className="size-4" />
          <span>Бот бардык жаңы кардарларга автоматтык жооп берет</span>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Жеке номериңиз (тааныштар, туугандар жазганда бот ушул номерди берет)</span>
          <input name="personal_phone" defaultValue={personalPhone} placeholder="+996 ..."
            className="w-full max-w-sm rounded-xl border border-slate-300 px-4 py-2 bg-white" />
        </label>
        <input type="hidden" name="agents_form" value="1" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="review_enabled" defaultChecked={reviewOn} />
          🔎 Текшерүүчү агент: боттун ар бир жообун жөнөтүүдөн мурун текшерет (жооп 2–4 сек кечигет)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="daily_report_enabled" defaultChecked={reportOn} />
          📋 Күндүк отчёт: ар күнү 20:00дө Telegram&apos;га боттун каталары жана сунуштар
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Спорттук форма тиккен өнөктөштүн номери (лекаласы жок кардарга бот ушуну берет)</span>
          <input name="partner_sew_phone" defaultValue={partnerPhone} placeholder="+996 ..."
            className="w-full max-w-sm rounded-xl border border-slate-300 px-4 py-2 bg-white" />
        </label>
        <div className="flex flex-wrap gap-4">
          <label className="block space-y-1">
            <span className="text-sm font-medium">1 м DTF пленканын өздүк наркы, сом</span>
            <input name="film_cost_m" type="number" min="0" step="0.01" defaultValue={filmCost} className="w-40 rounded-xl border border-slate-300 px-4 py-2 bg-white block" />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">1 м сублимация кагазынын өздүк наркы, сом</span>
            <input name="paper_cost_m" type="number" min="0" step="0.01" defaultValue={paperCost} className="w-40 rounded-xl border border-slate-300 px-4 py-2 bg-white block" />
          </label>
        </div>
        <p className="text-xs text-slate-500 -mt-2">Тапшырууда себестоимость ушуну менен печатник жазган метрден эсептелип сунушталат.</p>
        <fieldset className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2">
          <legend className="px-2 text-sm font-semibold">🏖 Эс алуу режими</legend>
          <div className="flex flex-wrap items-end gap-4">
            <label className="block space-y-1">
              <span className="text-sm">Башталат</span>
              <input name="vacation_from" type="date" defaultValue={vacFrom} className="rounded-xl border border-slate-300 px-4 py-2 bg-white block" />
            </label>
            <label className="block space-y-1">
              <span className="text-sm">Акыркы эс алуу күнү</span>
              <input name="vacation_to" type="date" defaultValue={vacTo} className="rounded-xl border border-slate-300 px-4 py-2 bg-white block" />
            </label>
          </div>
          <p className="text-sm">
            {vac ? (vac.active ? "🟢 Азыр эс алуу жүрүп жатат." : "🟡 Эс алуу пландалды.") : "⚪ Өчүк."}{" "}
            Бот кардарга эс алуу тууралуу айтып, мөөнөттү андан кийин эсептейт (14 күн мурун баштап айта баштайт). Эс алуу күндөрү кызматкерлерге эскертме барбайт. Акыркы күн өткөндө режим өзү өчөт. Өчүрүү үчүн күндөрдү тазалап, сактаңыз.
          </p>
        </fieldset>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Заказ даяр болчу саат (мөөнөт тилкеси ушул саатка чейин эсептелет)</span>
          <input name="due_hour" type="number" min="0" max="23" defaultValue={dueHour}
            className="w-28 rounded-xl border border-slate-300 px-4 py-2 bg-white" />
        </label>
        <textarea name="knowledge" defaultValue={knowledge} rows={24}
          className="w-full rounded-xl border border-slate-300 p-4 font-mono text-sm bg-white" />
        <div className="flex items-center gap-4">
          <button className="rounded-xl bg-emerald-600 text-white px-6 py-2">Сактоо</button>
          <span className="text-xs text-slate-400">Модель: {AI_MODEL}</span>
        </div>
      </form>

      <h2 className="text-xl font-bold mt-12" id="payqr">Төлөм QR-коду</h2>
      <p className="text-slate-500 mt-1 mb-4 text-sm">Кардар QR же реквизит сураса, бот ушул сүрөттү жана текстти жиберет. Сумманы бот айтпайт: аны менеджер ырастайт.</p>
      {qrMsg && <p className={`mb-3 rounded-lg px-3 py-2 text-sm ${qrMsg === "ok" ? "bg-emerald-50 text-emerald-900" : "bg-red-100 text-red-800"}`}>{qrMsg === "ok" ? "Сакталды" : qrMsg}</p>}
      <form method="post" action="/settings/qr" encType="multipart/form-data" className="space-y-4 max-w-xl">
        {payQr
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={`/settings/qr?v=${encodeURIComponent(payQr.path)}`} alt="Төлөм QR-коду" className="w-48 rounded-xl border" />
          : <p className="text-sm text-amber-800 bg-amber-100 rounded-lg px-3 py-2">QR жүктөлгөн эмес: кардар сураса, бот менеджерге өткөрөт.</p>}
        <label className="block space-y-1">
          <span className="text-sm font-medium">{payQr ? "Алмаштыруу үчүн жаңы сүрөт" : "QR сүрөтү"} (JPG/PNG, 4 МБга чейин)</span>
          <input name="qr" type="file" accept="image/jpeg,image/png" className="block text-sm" />
        </label>
        {payQr && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="clear" /> QR-кодду өчүрүү</label>}
        <label className="block space-y-1">
          <span className="text-sm font-medium">Реквизиттер (QR менен кошо кетет)</span>
          <textarea name="pay_text" defaultValue={payText} rows={2} placeholder="Мисалы: МБанк 0705 605 111, Пануртекс"
            className="w-full rounded-xl border border-slate-300 px-4 py-2 bg-white" />
        </label>
        <button className="rounded-xl bg-emerald-600 text-white px-6 py-2">QR-кодду сактоо</button>
      </form>

      <h2 className="text-xl font-bold mt-12" id="integrations">Тамга жана блокнот бот</h2>
      <p className="text-slate-500 mt-1 mb-4 text-sm">
        Заказдар Тамгага, желектер блокнот ботко ушул ачкычтар менен жөнөтүлөт. Ачкычты чатка жазбаңыз, ушул жерге гана коюңуз.
        Коюлган ачкыч кайра көрсөтүлбөйт: алмаштыруу үчүн жаңысын жазыңыз.
      </p>
      {intMsg && <p className={`mb-3 whitespace-pre-line rounded-lg px-3 py-2 text-sm max-w-xl ${/❌|туура эмес/.test(intMsg) ? "bg-red-100 text-red-800" : "bg-emerald-50 text-emerald-900"}`}>{intMsg}</p>}
      <form action={saveIntegrations} autoComplete="off" className="space-y-4 max-w-xl">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Тамганын ачкычы (Тамга → Интеграция → компаниянын ачкычы) {tamgaSet ? "✅ коюлган" : "❌ коюлган эмес"}</span>
          {prints.tamga && <span className="block text-xs text-slate-400 font-mono">ачкычтын изи: {prints.tamga}</span>}
          <input name="tamga_token" type="text" autoComplete="off" spellCheck={false} autoCapitalize="off" data-1p-ignore data-lpignore="true" style={{ WebkitTextSecurity: "disc" } as React.CSSProperties} placeholder={tamgaSet ? "Алмаштыруу үчүн жаңысын жазыңыз" : "Ачкычты ушул жерге коюңуз"}
            className="w-full rounded-xl border border-slate-300 px-4 py-2 bg-white font-mono" />
          {tamgaSet && <span className="flex items-center gap-2 text-sm"><input type="checkbox" name="tamga_token_clear" /> Өчүрүү</span>}
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Блокнот боттун дареги (мисалы, https://…lovable.app)</span>
          <input name="notebook_url" type="url" defaultValue={nbUrl} placeholder="https://"
            className="w-full rounded-xl border border-slate-300 px-4 py-2 bg-white" />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Блокнот боттун ачкычы (Telegram-бот → WhatsApp CRM ключи) {nbSet ? "✅ коюлган" : "❌ коюлган эмес"}</span>
          {prints.notebook && <span className="block text-xs text-slate-400 font-mono">ачкычтын изи: {prints.notebook}</span>}
          <input name="notebook_token" type="text" autoComplete="off" spellCheck={false} autoCapitalize="off" data-1p-ignore data-lpignore="true" style={{ WebkitTextSecurity: "disc" } as React.CSSProperties} placeholder={nbSet ? "Алмаштыруу үчүн жаңысын жазыңыз" : "Ачкычты ушул жерге коюңуз"}
            className="w-full rounded-xl border border-slate-300 px-4 py-2 bg-white" />
          {nbSet && <span className="flex items-center gap-2 text-sm"><input type="checkbox" name="notebook_token_clear" /> Өчүрүү</span>}
        </label>
        <button className="rounded-xl bg-emerald-600 text-white px-6 py-2">Ачкычтарды сактоо</button>
      </form>
    </div>
  );
}
