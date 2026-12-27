import { openDraftFor } from "@/lib/drafts";
import { notFound } from "next/navigation";
import { sql, getHistory, type Contact } from "@/lib/db";
import { contactFiles } from "@/lib/files";
import ContactList from "@/components/ContactList";
import AutoRefresh from "@/components/AutoRefresh";
import Bubbles from "@/components/Bubbles";
import { STATUS } from "@/components/labels";
import { sendManagerReply, toggleAI, setStatus } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function Conversation({ params }: PageProps<"/c/[id]">) {
  const id = Number((await params).id);
  const [c] = await sql<(Contact & { window_open: boolean; saved_name: string | null })[]>`
    SELECT *, (SELECT name FROM phonebook p WHERE p.wa_id = contacts.wa_id) AS saved_name, (last_inbound_at > now() - interval '24 hours') IS TRUE AS window_open
    FROM contacts WHERE id = ${id}`;
  if (!c) notFound();
  await sql`UPDATE contacts SET unread = 0 WHERE id = ${id}`;
  const messages = await getHistory(id, 200);
  const draft = await openDraftFor(id).catch(() => undefined);
  const files = await contactFiles(id, 200);
  const windowOpen = c.window_open;

  return (
    <div className="flex h-full">
      <AutoRefresh ms={3000} />
      <ContactList activeId={id} />
      <section className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-5 py-3 flex items-center gap-4">
          <div className="min-w-0">
            <div className="font-semibold">
              {c.saved_name || c.name || "Аты белгисиз"}
              {c.saved_name && c.name && c.name !== c.saved_name && (
                <span className="ml-2 text-xs font-normal text-slate-400">WhatsApp: {c.name}</span>
              )}
            </div>
            <a href={`https://wa.me/${c.wa_id}`} target="_blank" className="text-xs text-emerald-700">+{c.wa_id}</a>
          </div>
          <span className={`text-xs rounded-full px-2 py-0.5 ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
          <div className="ml-auto flex items-center gap-2">
            <a href={`tel:+${c.wa_id}`} className="text-sm rounded-lg border px-3 py-1.5 hover:bg-slate-50">📞 Чалуу</a>
            <form action={toggleAI.bind(null, id)}>
              <button className={`text-sm rounded-lg px-3 py-1.5 ${c.ai_enabled ? "bg-emerald-600 text-white" : "bg-slate-200"}`}>
                {c.ai_enabled ? "🤖 AI жооп берүүдө" : "🤖 AI өчүк — күйгүзүү"}
              </button>
            </form>
          </div>
        </header>

        <div className="flex-1 flex min-h-0">
          <div className="flex-1 overflow-y-auto p-5 bg-[#efeae2]">
            <Bubbles messages={messages} files={files} />
          </div>
          <aside className="w-72 shrink-0 border-l border-slate-200 bg-white p-4 text-sm space-y-4 overflow-y-auto">
            <div>
              <div className="text-xs uppercase text-slate-400 mb-1">Кардарга эмне керек (AI)</div>
              <div>{c.need ?? "—"}</div>
            </div>
            {c.handoff_reason && (
              <div>
                <div className="text-xs uppercase text-slate-400 mb-1">Менеджерге өткөрүү себеби</div>
                <div>{c.handoff_reason}</div>
              </div>
            )}
            <a href={draft ? `/orders/new?draft=${draft.id}` : `/orders/new?contact=${id}`} className="block text-center rounded-lg bg-emerald-600 text-white py-2 font-medium">
              📦 {draft ? "Боттун долбоорунан заказ ачуу" : "Заказ ачуу"}
            </a>
            <form action={setStatus.bind(null, id)} className="space-y-2">
              <div className="text-xs uppercase text-slate-400">Жыйынтык</div>
              <select name="status" defaultValue={c.status} className="w-full border rounded-lg px-2 py-1.5">
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              <input name="lost_reason" defaultValue={c.lost_reason ?? ""} placeholder="Сатылбаса — себеби"
                className="w-full border rounded-lg px-2 py-1.5" />
              <button className="w-full rounded-lg bg-slate-800 text-white py-1.5">Сактоо</button>
            </form>
          </aside>
        </div>

        <form action={sendManagerReply.bind(null, id)} className="bg-white border-t border-slate-200 p-3 flex gap-2">
          <input name="text" autoComplete="off" disabled={!windowOpen}
            placeholder={windowOpen ? "Менеджер катары жазуу..." : "24 сааттан ашты: кардар биринчи жазышы керек (же шаблон керек)"}
            className="flex-1 border rounded-xl px-4 py-2 disabled:bg-slate-100" />
          <button disabled={!windowOpen} className="rounded-xl bg-emerald-600 text-white px-5 disabled:opacity-40">Жөнөтүү</button>
        </form>
      </section>
    </div>
  );
}
