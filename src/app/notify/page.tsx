import { getSetting } from "@/lib/db";
import { getTgConfig } from "@/lib/telegram";
import { findChats, saveChatIds, saveTgToken, sendTgTest, setNotifyNew } from "./actions";

export const dynamic = "force-dynamic";

export default async function Notify({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const { token, chatIds } = await getTgConfig();
  const notifyNew = (await getSetting("tg_notify_new", "false")) === "true";
  const btn = "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800";
  const btn2 = "rounded-lg border px-4 py-2 text-sm hover:bg-slate-50";

  return (
    <div className="h-full overflow-y-auto p-8 max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">🔔 Менеджерге эскертмелер (Telegram)</h1>
      {msg && <div className="rounded-xl bg-white border px-4 py-3 text-sm whitespace-pre-wrap">{msg}</div>}

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-2 text-sm">
        <h2 className="font-semibold text-base">Абалы</h2>
        <div>Бот токени: {token ? "✅ сакталган" : "❌ жок"}</div>
        <div>Алуучулар (chat ID): {chatIds.length ? chatIds.join(", ") : "❌ жок"}</div>
        <p className="text-slate-500">
          Бот кардарды менеджерге өткөргөндө (заказ берүүгө даяр, адам менен сүйлөшкүсү келет, вышивка, опт ж.б.) ушул
          алуучуларга Telegram&apos;дан билдирүү келет.
        </p>
      </section>

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-3 text-sm">
        <h2 className="font-semibold text-base">1. Бот токени</h2>
        <p className="text-slate-500">Telegram&apos;да @BotFather → /newbot → берген токенди бул жерге гана коюңуз (чатка жибербеңиз).</p>
        <form action={saveTgToken} className="flex gap-2">
          <input name="token" type="password" autoComplete="off" placeholder={token ? "•••• сакталган (алмаштыруу үчүн жаңысын коюңуз)" : "123456789:AA…"}
            className="flex-1 rounded-lg border px-3 py-2" />
          <button className={btn}>Сактоо</button>
        </form>
      </section>

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-3 text-sm">
        <h2 className="font-semibold text-base">2. Ким алат</h2>
        <p className="text-slate-500">
          Ар бир менеджер ботту ачып <b>/start</b> деп жазсын (же ботту менеджерлер тобуна кошуңуз), анан баскычты басыңыз.
        </p>
        <form action={findChats}><button className={btn}>🔍 Chat ID&apos;ни табуу</button></form>
        <form action={saveChatIds} className="flex gap-2">
          <input name="chat_ids" defaultValue={chatIds.join(", ")} placeholder="123456789, -100…" className="flex-1 rounded-lg border px-3 py-2" />
          <button className={btn2}>Тизмени сактоо</button>
        </form>
      </section>

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-3 text-sm">
        <h2 className="font-semibold text-base">3. Текшерүү жана параметрлер</h2>
        <form action={sendTgTest}><button className={btn}>📨 Тест билдирүү жөнөтүү</button></form>
        <form action={setNotifyNew} className="flex items-center gap-3">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="on" defaultChecked={notifyNew} /> Жаңы кардар биринчи жолу жазганда да билдирүү
          </label>
          <button className={btn2}>Сактоо</button>
        </form>
      </section>
    </div>
  );
}
