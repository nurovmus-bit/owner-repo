import FilePicker from "@/components/FilePicker";
import SubmitButton from "@/components/SubmitButton";
import { sql } from "@/lib/db";
import { contactFiles } from "@/lib/files";
import { dayPlus } from "@/lib/stages";
import { getDraft } from "@/lib/drafts";
import ClientPicker from "@/components/ClientPicker";
import OrderFields from "@/components/OrderFields";
import { METHODS, attempt, flagCatalog, localPhone, stockItems, syncReady, tamgaClientByPhone, tamgaWorkers, type FlagKind, type StockItem, type TClient, type TWorker } from "@/lib/sync";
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
  const ready = await syncReady().catch(() => ({ tamga: false, notebook: false }));
  const [stockAll, stockErr] = ready.tamga ? await attempt(stockItems, [] as StockItem[]) : [[] as StockItem[], ""];
  const stock = stockAll.filter((x) => /футболк/i.test(x.name))
    .map((x) => ({ id: x.id, label: [x.name, x.color, x.size && `${x.size} р.`].filter(Boolean).join(" · "), qty: x.qty }));
  const [flagAll, flagErr0] = ready.notebook ? await attempt(flagCatalog, [] as FlagKind[]) : [[] as FlagKind[], "блокноттун ачкычы коюлган эмес (Жөндөөлөр)"];
  const flagErr = flagErr0;
  const flags = flagAll.map((f) => ({ v: `${f.kind}|${f.size}`, t: `${f.kindName} ${f.sizeName}`, price: f.price }));
  // Номери Тамгадагы кардарга дал келсе, ошол кардар өзү тандалат; болбосо аты (телефондогу же WhatsApp'тагы) же «Кардар 0555 …»
  const [picked] = ready.tamga && c ? await attempt(() => tamgaClientByPhone(c.wa_id), null as TClient | null) : [null];
  const defName = c?.name?.trim() || (c ? `Кардар ${localPhone(c.wa_id)}` : "");
  const dn = parseInt(d?.qty ?? "", 10);
  const init = {
    method: d?.kind === "sub" ? "Сублимация" : d?.kind === "flag" ? "flag" : d?.kind === "dtf" ? "DTF" : "",
    n: dn > 0 ? String(dn) : "",
    price: dn > 0 && d?.total ? String(Math.round((d.total / dn) * 100) / 100) : "",
  };
  // Тамгага байланган печатник жана каландрчылар, ставкасы Тамгадан
  const [tw] = ready.tamga ? await attempt(tamgaWorkers, [] as TWorker[]) : [[] as TWorker[]];
  const linkedStaff = ready.tamga ? await sql<{ id: number; name: string; tamga_worker_id: string }[]>`
    SELECT id, name, tamga_worker_id FROM staff WHERE active AND role IN ('print', 'cal') AND tamga_worker_id IS NOT NULL ORDER BY name` : [];
  const workers = linkedStaff.map((s) => ({ id: s.id, name: s.name, rate: tw.find((w) => w.id === s.tamga_worker_id)?.rate ?? 0 }));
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
        <ClientPicker name={defName} phone={c ? `+${c.wa_id}` : ""} picked={picked} tamga={ready.tamga} />
        <label className="block">Дата<input name="odate" type="date" required defaultValue={dayPlus()} max={dayPlus()} className={input} /></label>
        {d?.qty && <p className="text-sm text-slate-500">Бот жазган саны: {d.qty}{d.total ? ` · сумма: ${d.total} сом` : ""}</p>}
        <OrderFields design={d?.design ?? true} what={d?.what ?? ""} workers={workers} methods={METHODS.map((m) => ({ v: m.v, t: m.t, route: m.route }))} stock={stock} flags={flags} init={init} stockErr={stockErr} flagErr={flagErr}>
          <label className="block">Качан даяр болушу керек<input name="due" type="date" required defaultValue={d?.due ?? dayPlus(2)} className={input} /></label>
          {files.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="font-semibold">Кардар жиберген сүрөттөр: ушул заказга керектүүсүн белгилеңиз</legend>
              <FilePicker files={files} checked={(f) => f.created_at > since && !files.find((x) => x.id === f.id)?.used} />
            </fieldset>
          )}
        </OrderFields>
        <div className="flex gap-2">
          <SubmitButton>Создать</SubmitButton>
          <a href={c ? `/c/${c.id}` : "/orders"} className="min-h-11 rounded-lg px-4 py-2 text-sm font-semibold border bg-white flex items-center">Отмена</a>
        </div>
      </form>
    </div>
  );
}
