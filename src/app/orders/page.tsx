import Link from "next/link";
import AutoRefresh from "@/components/AutoRefresh";
import { DueBar, DueTag, PayTag } from "@/components/OrderTags";
import { listOrders } from "@/lib/orders";
import { listOpenDrafts } from "@/lib/drafts";
import { dismissDraft } from "./actions";
import { STAGES, WORK, daysTo, dm, som } from "@/lib/stages";
import { FIRST_NUDGE, workMinutes } from "@/lib/worktime";

export const dynamic = "force-dynamic";

export default async function Orders({ searchParams }: { searchParams: Promise<{ q?: string; view?: string }> }) {
  const { q = "", view } = await searchParams;
  const [all, drafts] = await Promise.all([listOrders(), listOpenDrafts()]);
  const active = all.filter((o) => o.stage !== "done");
  const debts = all.filter((o) => o.stage === "done" && o.paid < o.total).sort((a, b) => (a.debt_due ?? "") < (b.debt_due ?? "") ? -1 : 1);
  const left = (l: typeof all) => l.reduce((s, o) => s + o.total - o.paid, 0);
  const late = active.filter((o) => daysTo(o.due) < 0).length;
  const found = all.filter((o) => `${o.id} ${o.client} ${o.what} ${o.phone}`.toLowerCase().includes(String(q).toLowerCase()));
  const tab = (on: boolean) => `min-h-11 flex items-center rounded-lg px-4 text-sm font-semibold ${on ? "bg-slate-900 text-white" : "bg-white border"}`;

  return (
    <div className="h-full flex flex-col p-4 gap-3">
      {!q && <AutoRefresh ms={8000} />}
      <div className="flex flex-wrap gap-2 items-center">
        <Link href="/orders" className={tab(view !== "debt")}>Такта</Link>
        <Link href="/orders?view=debt" className={tab(view === "debt")}>Карыздар · {debts.length}</Link>
        <Link href="/orders/new" className="min-h-11 flex items-center rounded-lg px-4 text-sm font-semibold bg-emerald-700 text-white">Жаңы заказ</Link>
        {view !== "debt" && (
          <form className="flex-1 min-w-48 max-w-sm">
            <input name="q" type="search" defaultValue={q} aria-label="Издөө" placeholder="Кардар же № боюнча издөө" className="w-full min-h-11 rounded-lg border bg-white px-3 text-base" />
          </form>
        )}
      </div>
      {drafts.length > 0 && view !== "debt" && !q && (
        <section className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-2">
          <h2 className="font-bold text-sm">📦 Боттон келген заказдар · {drafts.length}</h2>
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {drafts.map((d) => (
              <li key={d.id} className="w-72 shrink-0 bg-white rounded-lg border p-3 text-sm space-y-1">
                <div className="font-semibold truncate">{d.client}</div>
                <div className="truncate">{d.what}</div>
                <div className="text-slate-500 text-xs">
                  {d.qty}{d.due ? ` · ${dm(d.due)} чейин` : ""}{d.total ? ` · ${som(d.total)}` : ""}
                </div>
                <div className="flex gap-2 pt-1">
                  <Link href={`/orders/new?draft=${d.id}`} className="flex-1 min-h-10 flex items-center justify-center rounded-lg bg-emerald-700 text-white font-semibold">Заказ ачуу</Link>
                  <Link href={`/c/${d.contact_id}`} className="min-h-10 flex items-center rounded-lg border px-3">Чат</Link>
                  <form action={dismissDraft.bind(null, d.id)}>
                    <button className="min-h-10 rounded-lg border px-3 text-slate-500" title="Керек эмес">✕</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span><b className="text-lg">{active.length}</b> иште</span>
        <span className={late ? "text-red-700" : ""}><b className="text-lg">{late}</b> кечикти</span>
        <span><b className="text-lg">{som(left(active))}</b> төлөнө элек</span>
        <span><b className="text-lg">{som(left(debts))}</b> карызда</span>
      </div>
      {view === "debt" ? (
        <div className="overflow-y-auto space-y-2 max-w-3xl">
          {!debts.length && <p className="text-slate-500">Карыз жок</p>}
          {debts.map((o) => (
            <Link key={o.id} href={`/orders/${o.id}`} className="flex items-center justify-between gap-3 bg-white rounded-xl border p-4">
              <span className="min-w-0">
                <b className="block">{o.client}</b>
                <span className="block text-sm text-slate-600">№{o.id} · {o.what}, {o.qty}</span>
                {o.debt_due && <span className={`text-sm ${daysTo(o.debt_due) < 0 ? "text-red-700 font-semibold" : "text-slate-600"}`}>
                  {daysTo(o.debt_due) < 0 ? `Мөөнөтү ${-daysTo(o.debt_due)} күн өттү` : `Төлөөчү күнү: ${dm(o.debt_due)}`}</span>}
              </span>
              <b className="text-lg whitespace-nowrap">{som(o.total - o.paid)}</b>
            </Link>
          ))}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex gap-3 overflow-x-auto pb-2">
          {STAGES.map((s) => {
            const list = found.filter((o) => o.stage === s.key);
            return (
              <section key={s.key} className="w-64 shrink-0 bg-slate-200/70 rounded-xl p-2 flex flex-col">
                <h2 className="flex justify-between text-sm font-bold px-1"><span>{s.label}</span><span>{list.length}</span></h2>
                <p className="text-xs text-slate-500 px-1 pb-2">{s.who}</p>
                <div className="overflow-y-auto space-y-2">
                  {list.map((o) => {
                    const stuck = Boolean(WORK[s.key]) && !o.taken_by && workMinutes(o.stage_at) >= FIRST_NUDGE;
                    return (
                    <Link key={o.id} href={`/orders/${o.id}`} className={`block rounded-lg border p-3 space-y-2 ${stuck ? "bg-red-50 border-2 border-red-600" : daysTo(o.due) < 0 ? "bg-white border-2 border-red-500" : "bg-white hover:border-emerald-600"}`}>
                      <span className="block text-xs text-slate-500">№{o.id}</span>
                      <b className="block">{o.client}</b>
                      <span className="block text-sm text-slate-600">{o.what}, {o.qty}</span>
                      <span className="flex flex-wrap gap-1"><DueTag o={o} /><PayTag o={o} /></span>
                      <DueBar o={o} />
                      {s.key === "approve" && <span className="block text-xs text-slate-500">{o.fix_at ? "Кардар оңдоону сурады" : o.sent_ver === o.ver ? "Кардардын жообун күтүүдө" : "Кардарга жөнөтүлө элек"}</span>}
                      {WORK[s.key] && <span className={`block text-xs ${stuck ? "text-red-700 font-bold" : "text-slate-500"}`}>{o.taken_name ? `${o.taken_name} иштеп жатат` : "Кабыл алына элек"}</span>}
                    </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
