import { getSetting } from "@/lib/db";
import { getKnowledge, AI_MODEL } from "@/lib/ai";
import { saveKnowledge } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function Settings() {
  const knowledge = await getKnowledge();
  const enabled = (await getSetting("bot_enabled", "true")) === "true";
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
        <textarea name="knowledge" defaultValue={knowledge} rows={24}
          className="w-full rounded-xl border border-slate-300 p-4 font-mono text-sm bg-white" />
        <div className="flex items-center gap-4">
          <button className="rounded-xl bg-emerald-600 text-white px-6 py-2">Сактоо</button>
          <span className="text-xs text-slate-400">Модель: {AI_MODEL}</span>
        </div>
      </form>
    </div>
  );
}
