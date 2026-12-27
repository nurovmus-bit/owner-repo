import FilePicker from "@/components/FilePicker";
import SubmitButton from "@/components/SubmitButton";
import { sql } from "@/lib/db";
import { contactFiles } from "@/lib/files";
import { dayPlus } from "@/lib/stages";
import { createOrder } from "../actions";

export const dynamic = "force-dynamic";

export default async function NewOrder({ searchParams }: { searchParams: Promise<{ contact?: string; msg?: string }> }) {
  const { contact, msg } = await searchParams;
  const cid = Number(contact) || 0;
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
        {c?.need && <p className="rounded-lg bg-slate-100 px-3 py-2">Жазышуудан: {c.need}</p>}
        <input type="hidden" name="contact" value={c?.id ?? ""} />
        <div className="grid sm:grid-cols-2 gap-4">
          <label>Кардар<input name="client" required defaultValue={c?.name ?? ""} className={input} /></label>
          <label>WhatsApp номери<input name="phone" type="tel" defaultValue={c ? `+${c.wa_id}` : ""} placeholder="0700 …" className={input} /></label>
          <label>Эмне жасайбыз<input name="what" required placeholder="Мисалы, желек 1 × 2 м" className={input} /></label>
          <label>Саны<input name="qty" required placeholder="10 даана" className={input} /></label>
          <label>Баасы, сом<input name="total" type="number" min="0" required className={input} /></label>
          <label>Аванс, сом<input name="paid" type="number" min="0" defaultValue="0" className={input} /></label>
          <label>Качан даяр болушу керек<input name="due" type="date" required defaultValue={dayPlus(2)} className={input} /></label>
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
            <label key={v} className="flex items-center gap-3 min-h-11 text-base"><input type="radio" name="kind" value={v} required className="size-5" />{t}</label>
          ))}
        </fieldset>
        <label className="flex items-center gap-3 min-h-11 text-base"><input type="checkbox" name="design" defaultChecked className="size-5" />Дизайн керек (макет даяр болсо, белгини алып салыңыз)</label>
        <SubmitButton>Заказды ачуу</SubmitButton>
      </form>
    </div>
  );
}
