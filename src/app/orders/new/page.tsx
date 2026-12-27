import FilePicker from "@/components/FilePicker";
import SubmitButton from "@/components/SubmitButton";
import { sql } from "@/lib/db";
import { contactFiles } from "@/lib/files";
import { dayPlus } from "@/lib/stages";
import { getDraft } from "@/lib/drafts";
import { createOrder } from "../actions";

export const dynamic = "force-dynamic";

export default async function NewOrder({ searchParams }: { searchParams: Promise<{ contact?: string; msg?: string; draft?: string }> }) {
  const { contact, msg, draft: draftId } = await searchParams;
  const draft = draftId ? await getDraft(Number(draftId)) : undefined;
  const d = draft?.status === "open" ? draft : undefined;
  const cid = Number(contact) || d?.contact_id || 0;
  const [c] = cid
    ? await sql<{ id: number; wa_id: string; name: string | null; need: string | null }[]>`
        SELECT id, wa_id, COALESCE((SELECT name FROM phonebook p WHERE p.wa_id = contacts.wa_id), name) AS name, need
        FROM contacts WHERE id = ${cid}`
    : [];
  const files = c ? await contactFiles(c.id) : [];
  // Эски заказдарга кирбеген, акыркы 7 күндө келгендер өзү белгиленип турат
  const { since } = (await sql<{ since: Date }[]>`SELECT now() - interval '7 days' AS since`)[0];
  const input = "mt-1 w-full min-h-11 rounded-lg border bg-white px-3 text-base";
  return (
    <div className="h-full overflow-y-auto p-4 md:p-8">
      <form action={createOrder} className="max-w-2xl bg-white rounded-2xl p-5 space-y-4 text-sm">
        <h1 className="text-2xl font-bold">Жаңы заказ</h1>
        {msg && <p className="rounded-lg bg-red-100 text-red-800 px-3 py-2">{msg}</p>}
        {d && <p className="rounded-lg bg-emerald-50 text-emerald-900 px-3 py-2">📦 Бот кардар менен сүйлөшүп толтурду. Текшерип, керек болсо оңдоп, «Заказды ачуу» басыңыз.{d.notes && <><br />Кошумча: {d.notes}</>}</p>}
        {draft && !d && <p className="rounded-lg bg-amber-100 text-amber-900 px-3 py-2">Бул долбоор боюнча заказ мурун ачылган же өчүрүлгөн.</p>}
        {c?.need && <p className="rounded-lg bg-slate-100 px-3 py-2">Жазышуудан: {c.need}</p>}
        <input type="hidden" name="draft" value={d?.id ?? ""} />
        <input type="hidden" name="contact" value={c?.id ?? ""} />
        <div className="grid sm:grid-cols-2 gap-4">
          <label>Кардар<input name="client" required defaultValue={c?.name ?? ""} className={input} /></label>
          <label>WhatsApp номери<input name="phone" type="tel" defaultValue={c ? `+${c.wa_id}` : ""} placeholder="0700 …" className={input} /></label>
          <label>Эмне жасайбыз<input name="what" required defaultValue={d?.what ?? ""} placeholder="Мисалы, желек 1 × 2 м" className={input} /></label>
          <label>Саны<input name="qty" required defaultValue={d?.qty ?? ""} placeholder="10 даана" className={input} /></label>
          <label>Баасы, сом<input name="total" type="number" min="0" required defaultValue={d?.total ?? undefined} className={input} /></label>
          <label>Аванс, сом<input name="paid" type="number" min="0" defaultValue="0" className={input} /></label>
          <label>Качан даяр болушу керек<input name="due" type="date" required defaultValue={d?.due ?? dayPlus(2)} className={input} /></label>
        </div>
        {files.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="font-semibold">Кардар жиберген сүрөттөр: ушул заказга керектүүсүн белгилеңиз</legend>
            <FilePicker files={files} checked={(f) => f.created_at > since && !files.find((x) => x.id === f.id)?.used} />
          </fieldset>
        )}
        <fieldset className="space-y-1">
          <legend className="font-semibold">Кайсы жолдон өтөт</legend>
          {[["dtf", "DTF: печать гана"], ["sub", "Сублимация, кездеме: печать, каландр"], ["flag", "Желек: печать, каландр, тигүү"]].map(([v, t]) => (
            <label key={v} className="flex items-center gap-3 min-h-11 text-base"><input type="radio" name="kind" value={v} required defaultChecked={d?.kind === v} className="size-5" />{t}</label>
          ))}
        </fieldset>
        <label className="flex items-center gap-3 min-h-11 text-base"><input type="checkbox" name="design" defaultChecked={d?.design ?? true} className="size-5" />Дизайн керек (макет даяр болсо, белгини алып салыңыз)</label>
        <SubmitButton>Заказды ачуу</SubmitButton>
      </form>
    </div>
  );
}
