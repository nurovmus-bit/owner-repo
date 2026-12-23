import { getWaConfig, graph } from "@/lib/whatsapp";
import { createTemplate, findWabaId, sendTemplateTo } from "./actions";

export const dynamic = "force-dynamic";

type Tpl = { id: string; name: string; status: string; category: string; language: string; components?: { type: string; text?: string }[] };

const statusColor: Record<string, string> = {
  APPROVED: "bg-emerald-100 text-emerald-800",
  PENDING: "bg-amber-100 text-amber-800",
  REJECTED: "bg-red-100 text-red-800",
};

export default async function Templates({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const { wabaId, token } = await getWaConfig();
  let templates: Tpl[] = [];
  let loadError = "";
  if (token && wabaId) {
    try {
      const res = await graph(`${wabaId}/message_templates?fields=name,status,category,language,components&limit=100`, undefined, "GET");
      templates = res.data ?? [];
    } catch (e) {
      loadError = e instanceof Error ? e.message : String(e);
    }
  }
  const approved = templates.filter((t) => t.status === "APPROVED");
  const btn = "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800";
  const input = "w-full rounded-lg border px-3 py-2";

  return (
    <div className="h-full overflow-y-auto p-8 max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">📋 Message templates · Шаблондор</h1>
      <p className="text-sm text-slate-500">
        WhatsApp Business Management API. Templates are needed to message a customer more than 24 hours after their last
        message (order ready, payment reminder, etc.). WABA ID: {wabaId || "—"}
      </p>
      {msg && <pre className="rounded-xl bg-white border px-4 py-3 text-xs whitespace-pre-wrap break-all">{msg}</pre>}

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-3 text-sm">
        <h2 className="font-semibold text-base">Templates in this WhatsApp Business Account ({templates.length})</h2>
        {!token ? (
          <div>❌ WhatsApp is not connected</div>
        ) : !wabaId ? (
          <form action={findWabaId} className="space-y-2">
            <div>⚠ WABA ID is not saved yet. Easiest way: send any WhatsApp message to the bot&apos;s number, then refresh this page — the ID is taken from the incoming webhook.</div>
            <button className={btn}>🔍 Find WABA ID automatically</button>
          </form>
        ) : loadError ? (
          <div className="text-red-700 break-all">⚠ {loadError}</div>
        ) : (
          <table className="w-full text-left">
            <thead className="text-slate-500">
              <tr><th className="py-1">Name</th><th>Category</th><th>Language</th><th>Status</th><th>Body</th></tr>
            </thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.id} className="border-t align-top">
                  <td className="py-2 font-mono">{t.name}</td>
                  <td>{t.category}</td>
                  <td>{t.language}</td>
                  <td><span className={`rounded px-2 py-0.5 text-xs ${statusColor[t.status] ?? "bg-slate-100"}`}>{t.status}</span></td>
                  <td className="text-slate-600 max-w-xs">{t.components?.find((c) => c.type === "BODY")?.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-3 text-sm">
        <h2 className="font-semibold text-base">➕ Create a new template</h2>
        <form action={createTemplate} className="grid grid-cols-3 gap-3">
          <label className="col-span-3">Name (lowercase, _)
            <input name="name" required defaultValue={`order_ready_v${templates.length + 1}`} className={input} />
          </label>
          <label>Category
            <select name="category" className={input} defaultValue="UTILITY">
              <option value="UTILITY">UTILITY</option>
              <option value="MARKETING">MARKETING</option>
            </select>
          </label>
          <label>Language
            <select name="language" className={input} defaultValue="ru">
              <option value="ru">Russian (ru)</option>
              <option value="ky_KG">Kyrgyz (ky_KG)</option>
              <option value="en_US">English (en_US)</option>
            </select>
          </label>
          <div />
          <label className="col-span-3">Body text (variables: {"{{1}}"}, {"{{2}}"} …)
            <textarea name="body" required rows={3} className={input}
              defaultValue={"Здравствуйте, {{1}}! Ваш заказ №{{2}} готов. Забрать можно по адресу: ул. Иманалы Айдарбекова, 208, с 09:00 до 18:00. Panurtex"} />
          </label>
          <label className="col-span-3">Example values for variables, separated by |
            <input name="examples" placeholder="Айбек | 1024" defaultValue="Айбек | 1024" className={input} />
          </label>
          <div className="col-span-3"><button className={btn}>Create template via API</button></div>
        </form>
      </section>

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-3 text-sm">
        <h2 className="font-semibold text-base">📨 Send an approved template</h2>
        <form action={sendTemplateTo} className="grid grid-cols-3 gap-3">
          <label>Template
            <select name="template" className={input}>
              {approved.map((t) => (
                <option key={t.id} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</option>
              ))}
            </select>
          </label>
          <label>Phone (with country code)
            <input name="to" placeholder="996…" className={input} />
          </label>
          <label>Variable values, separated by |
            <input name="params" placeholder="Айбек | 1024" className={input} />
          </label>
          <div className="col-span-3"><button className={btn} disabled={!approved.length}>Send</button></div>
        </form>
      </section>
    </div>
  );
}
