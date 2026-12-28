import Link from "next/link";
import { sql, type Contact } from "@/lib/db";
import { STATUS, fmtTime } from "./labels";

export default async function ContactList({ activeId, className = "" }: { activeId?: number; className?: string }) {
  const contacts = await sql<(Contact & { last_body: string | null; saved_name: string | null })[]>`
    SELECT c.*, (SELECT name FROM phonebook p WHERE p.wa_id = c.wa_id) AS saved_name,
                (SELECT body FROM messages m WHERE m.contact_id = c.id AND m.sender <> 'system'
                 ORDER BY created_at DESC, id DESC LIMIT 1) AS last_body
    FROM contacts c ORDER BY last_message_at DESC LIMIT 200`;
  return (
    <div className={`w-full md:w-80 shrink-0 border-r border-slate-200 bg-white h-full overflow-y-auto ${className}`}>
      <div className="px-4 py-4 border-b border-slate-200 font-semibold">Диалогдор ({contacts.length})</div>
      {contacts.length === 0 && (
        <div className="p-6 text-sm text-slate-500">Азырынча диалог жок. «Тест-чат» бөлүмүнөн текшерип көрүңүз.</div>
      )}
      {contacts.map((c) => {
        const s = STATUS[c.status];
        return (
          <Link key={c.id} href={`/c/${c.id}`}
            className={`block px-4 py-3 border-b border-slate-100 hover:bg-slate-50 ${activeId === c.id ? "bg-emerald-50" : ""}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium truncate">{c.saved_name || c.name || `+${c.wa_id}`}</span>
              <span className="text-[11px] text-slate-400 shrink-0">{fmtTime(c.last_message_at)}</span>
            </div>
            <div className="text-sm text-slate-500 truncate">{c.last_body ?? "—"}</div>
            <div className="mt-1 flex items-center gap-2">
              <span className={`text-[11px] rounded-full px-2 py-0.5 ${s.cls}`}>{s.label}</span>
              {!c.ai_enabled && <span className="text-[11px] text-slate-500">🤖 өчүк</span>}
              {c.unread > 0 && activeId !== c.id && (
                <span className="ml-auto text-[11px] rounded-full bg-emerald-600 text-white px-2">{c.unread}</span>
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
