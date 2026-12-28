import { getSetting } from "@/lib/db";
import { getKnowledge, AI_MODEL } from "@/lib/ai";
import { saveIntegrations, saveKnowledge } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function Settings() {
  const knowledge = await getKnowledge();
  const enabled = (await getSetting("bot_enabled", "true")) === "true";
  const [tamgaSet, nbSet, nbUrl] = [!!(await getSetting("tamga_token")), !!(await getSetting("notebook_token")), await getSetting("notebook_url")];
  const dueHour = await getSetting("due_hour", "18");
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

      <h2 className="text-xl font-bold mt-12" id="integrations">Тамга жана блокнот бот</h2>
      <p className="text-slate-500 mt-1 mb-4 text-sm">
        Заказдар Тамгага, желектер блокнот ботко ушул ачкычтар менен жөнөтүлөт. Ачкычты чатка жазбаңыз, ушул жерге гана коюңуз.
        Коюлган ачкыч кайра көрсөтүлбөйт: алмаштыруу үчүн жаңысын жазыңыз.
      </p>
      <form action={saveIntegrations} className="space-y-4 max-w-xl">
        <label className="block space-y-1">
          <span className="text-sm font-medium">Тамганын ачкычы (Тамга → Интеграция → компаниянын ачкычы) {tamgaSet ? "✅ коюлган" : "❌ коюлган эмес"}</span>
          <input name="tamga_token" type="password" autoComplete="off" placeholder={tamgaSet ? "Алмаштыруу үчүн жаңысын жазыңыз" : "Ачкычты ушул жерге коюңуз"}
            className="w-full rounded-xl border border-slate-300 px-4 py-2 bg-white" />
          {tamgaSet && <span className="flex items-center gap-2 text-sm"><input type="checkbox" name="tamga_token_clear" /> Өчүрүү</span>}
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Блокнот боттун дареги (мисалы, https://…lovable.app)</span>
          <input name="notebook_url" type="url" defaultValue={nbUrl} placeholder="https://"
            className="w-full rounded-xl border border-slate-300 px-4 py-2 bg-white" />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Блокнот боттун ачкычы (Telegram-бот → WhatsApp CRM ключи) {nbSet ? "✅ коюлган" : "❌ коюлган эмес"}</span>
          <input name="notebook_token" type="password" autoComplete="off" placeholder={nbSet ? "Алмаштыруу үчүн жаңысын жазыңыз" : "Ачкычты ушул жерге коюңуз"}
            className="w-full rounded-xl border border-slate-300 px-4 py-2 bg-white" />
          {nbSet && <span className="flex items-center gap-2 text-sm"><input type="checkbox" name="notebook_token_clear" /> Өчүрүү</span>}
        </label>
        <button className="rounded-xl bg-emerald-600 text-white px-6 py-2">Ачкычтарды сактоо</button>
      </form>
    </div>
  );
}
