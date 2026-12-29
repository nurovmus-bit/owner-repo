import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import AutoRefresh from "@/components/AutoRefresh";
import FileGrid from "@/components/FileGrid";
import FileUpload from "@/components/FileUpload";
import WorkClient from "@/components/WorkClient";
import PressPick from "@/components/PressPick";
import { DueBar, DueTag } from "@/components/OrderTags";
import { fmtTime } from "@/components/labels";
import { filesFor, isPassed, orderFiles } from "@/lib/files";
import { ensurePrintLink, getEvents, listOrders, sharesFor, staffByToken, type Order } from "@/lib/orders";
import TzView from "@/components/TzView";
import { ROLES, WORK, type Stage } from "@/lib/stages";
import { isWorkTime } from "@/lib/worktime";
import { sql } from "@/lib/db";
import { PAY_ROLES, attempt, ensureSync, payFor, syncReady, tamgaWorkers, type SyncOrder, type TWorker } from "@/lib/sync";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "Менин иштерим · Panurtex", robots: "noindex", referrer: "no-referrer",
    manifest: `/w/${token}/app.webmanifest`,
    icons: { icon: "/favicon.ico", apple: "/pwa/work-180.png" },
    appleWebApp: { capable: true, title: "Менин иштерим", statusBarStyle: "default" },
  };
}
export const viewport: Viewport = { themeColor: "#1d4ed8" };

/** Кызматкердин барагы: өз этабындагы иштер гана. Акча жана кардардын номери көрсөтүлбөйт. */
export default async function Work({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ msg?: string }>;
}) {
  const { token } = await params;
  const s = await staffByToken(token);
  if (!s || !WORK[s.role as Stage]) notFound();
  const { msg } = await searchParams;
  await ensurePrintLink().catch(() => undefined);
  const all = await listOrders();
  const mine = all.filter((o) => o.stage === s.role);
  const passed = all.filter((o) => isPassed(o, s));
  const act = `/w/${token}/act`;
  await ensureSync().catch(() => undefined);
  // DTF заказдарында печатник жана каландрчы өз акысын жазат (Тамганын айлык бөлүмүнө түшөт)
  const payer = PAY_ROLES.includes(s.role);
  // DTF акысы: печатник «ким жабыштырды» деп тандаган адамга гана көрүнөт (эски заказдарда — печатникке)
  const myShares = payer ? await sql<{ order_id: number; qty: number | null }[]>`SELECT order_id, qty FROM press_share WHERE staff_id = ${s.id}`.catch(() => []) : [];
  const dtf = payer ? (all as (SyncOrder & { presser_id?: number | null; film_only?: boolean })[]).filter((o) => o.method === "DTF" && !o.film_only
    && (myShares.some((x) => x.order_id === o.id) || (o.presser_id == null && s.role === "print" && o.route.indexOf(o.stage) > o.route.indexOf("print")))) : [];
  const cals = s.role === "print" ? await sql<{ id: number; name: string }[]>`SELECT id, name FROM staff WHERE role = 'cal' AND active ORDER BY name` : [];
  const tw = (s as { tamga_worker_id?: string | null }).tamga_worker_id;
  const [workers] = payer && tw && (await syncReady().catch(() => ({ tamga: false }))).tamga ? await attempt(tamgaWorkers, [] as TWorker[]) : [[] as TWorker[]];
  const myRate = workers.find((w) => w.id === tw)?.rate;
  const mine2 = await Promise.all(dtf.map(async (o) => ({ o, p: (await payFor(o.id)).find((x) => x.staff_id === s.id) })));

  const card = async (o: Order) => {
    const notes = (await getEvents(o.id)).filter((e) => e.kind === "note");
    // Каландрда бир заказды бир нече киши бирге бүтүрөт: бирөө кабыл алса, каалаганы «Бүттү» басат
    const own = o.stage === s.role && (o.taken_by === s.id || (s.role === "cal" && Boolean(o.taken_by)));
    const files = filesFor(s.role, o, await orderFiles(o.id));
    const design = s.role === "design";
    const past = o.stage !== s.role;
    const groups = design
      ? [{ t: "Кардардан", l: files.filter((f) => f.kind === "ref") },
         ...[...new Set(files.filter((f) => f.ver).map((f) => f.ver))].map((v) => ({
           t: `${v}-вариант${v === o.ok_ver ? ", бекитилген" : v === o.ver ? "" : ", эски"}`, l: files.filter((f) => f.ver === v) }))]
      : [{ t: files.some((f) => f.ver) ? (o.ok_ver === o.ver ? "Бекитилген макет" : "Макет") : "Кардардын сүрөттөрү", l: files }];
    return (
      <article key={o.id} className="bg-white rounded-2xl border p-4 space-y-3">
        <div className="flex justify-between items-center gap-2"><span className="text-slate-500">№{o.id}</span><DueTag o={o} /></div>
        <DueBar o={o} />
        <h3 className="text-xl font-bold">{o.client}</h3>
        <p>{o.what}, {o.qty}</p>
        <TzView tz={o.tz} link={s.role === "cal" ? null : o.print_link} />
        {notes.length > 0 && (
          <ul className="text-sm bg-slate-100 rounded-lg px-3 py-2 space-y-1">
            {notes.map((e) => <li key={e.id} className="break-words"><time className="text-slate-500">{fmtTime(e.created_at)}</time> {e.body}</li>)}
          </ul>
        )}
        {groups.map((g) => g.l.length > 0 && (
          <div key={g.t} className="space-y-1"><h4 className="text-sm font-semibold text-slate-600">{g.t}</h4><FileGrid files={g.l} base={`/w/${token}/f`} /></div>
        ))}
        {design && (own || past) && (
          <div className="flex flex-wrap gap-2">
            {own && <FileUpload url={`/w/${token}/files`} order={o.id} kind="design" label="Макет жүктөө" accept="image/*,application/pdf" />}
          </div>
        )}
        {design && (own || past) && (
          <form method="post" action={act} className="flex gap-2">
            <input type="hidden" name="id" value={o.id} />
            <input type="hidden" name="a" value="link" />
            <input name="text" defaultValue={o.print_link ?? ""} maxLength={1000} aria-label="Печать файлы кайда сакталган" placeholder="Печать файлынын шилтемеси же папкасы" className="flex-1 min-w-0 min-h-11 rounded-lg border px-3 text-base" />
            <button className="min-h-11 rounded-lg border px-4 font-semibold">Сактоо</button>
          </form>
        )}
        {o.pressing && own ? <PressStatus id={o.id} /> : past ? <p className="text-slate-600">{o.stage === "approve" ? "Кардардын жообун күтүп жатабыз" : "Печатка өттү"}</p> : o.taken_by && !own ? <p className="text-slate-600">{o.taken_name} иштеп жатат</p> : (
          <form method="post" action={act} className="space-y-2">
            <input type="hidden" name="id" value={o.id} />
            {own && s.role === "print" && <PrintFields o={o} me={s} cals={cals} />}
            {own && s.role === "cal" && <CalFields />}
            <button name="a" value={own ? "done" : "take"} className="w-full min-h-14 rounded-xl bg-emerald-700 text-white text-lg font-semibold">
              {own ? WORK[o.stage] : "Кабыл алдым"}
            </button>
          </form>
        )}
        {own && (
          <form method="post" action={act} className="flex gap-2">
            <input type="hidden" name="id" value={o.id} />
            <input type="hidden" name="a" value="note" />
            <input name="text" required maxLength={1000} aria-label="Эскертүү" placeholder="Мисалы, кара боёк түгөндү" className="flex-1 min-w-0 min-h-11 rounded-lg border px-3 text-base" />
            <button className="min-h-11 rounded-lg border px-4 font-semibold">Жазуу</button>
          </form>
        )}
      </article>
    );
  };
  const group = async (title: string, list: Order[], empty?: string) =>
    list.length || empty ? (
      <section className="space-y-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {list.length ? await Promise.all(list.map(card)) : <p className="text-slate-500">{empty}</p>}
      </section>
    ) : null;

  const payCard = ({ o, p }: (typeof mine2)[number]) => (
            <article key={o.id} className="bg-white rounded-2xl border p-4 space-y-2">
              <div className="flex justify-between gap-2"><b>№{o.id} · {o.client}</b><span className="text-slate-500">{o.qty}</span></div>
              {p ? (
                <p className="text-emerald-800">✅ Жазылды: {p.qty} даана{p.rate != null ? ` × ${Number(p.rate)} сом` : ""}{p.sent ? "" : " (Тамгага жөнөтүлүп жатат)"}</p>
              ) : (
                <form method="post" action={act} className="flex flex-wrap gap-2 items-end">
                  <input type="hidden" name="id" value={o.id} />
                  <input type="hidden" name="a" value="pay" />
                  <label className="text-sm">Канча даана<input name="qty" type="number" min="1" step="1" required defaultValue={myShares.some((x) => x.order_id === o.id) ? myShares.find((x) => x.order_id === o.id)?.qty ?? undefined : o.n ?? undefined} className="block w-28 min-h-11 rounded-lg border px-3 text-base" /></label>
                  <label className="text-sm">1 даанага, сом<input name="rate" type="number" min="0" step="0.01" defaultValue={myRate ?? undefined} placeholder="Тамгадагы" className="block w-28 min-h-11 rounded-lg border px-3 text-base" /></label>
                  <button className="min-h-11 rounded-lg bg-emerald-700 text-white px-4 font-semibold">Жазуу</button>
                </form>
              )}
            </article>
  );
  // Жабыштырып, санын жаза элек заказдар — эң жогоруда
  const pending = mine2.filter(({ o, p }) => !p && myShares.some((x) => x.order_id === o.id && x.qty == null));
  const rest = mine2.filter((x) => !pending.includes(x));
  return (
    <div className="max-w-xl mx-auto p-4 space-y-6">
      <AutoRefresh ms={15000} />
      <header><h1 className="text-2xl font-bold">{s.name}</h1><p className="text-slate-600">{ROLES[s.role]}</p></header>
      <a href="https://gettamga.com/my-salary" target="_blank" rel="noreferrer"
        className="flex items-center justify-center gap-2 min-h-14 rounded-xl bg-blue-700 text-white text-lg font-semibold">
        ⏰ Келдим / Кеттим / Суроо (Тамга)
      </a>
      <WorkClient waiting={mine.filter((o) => !o.taken_by).map((o) => o.id)} open={isWorkTime()} />
      {msg && <p className="rounded-lg bg-amber-100 text-amber-900 px-3 py-2">{msg}</p>}
      {pending.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">🧷 Канча даана жабыштырдыңыз?</h2>
          <p className="text-sm text-slate-600">Өзүңүз жабыштырган санды жазыңыз. Баары жазганда заказ менеджерге өтөт.</p>
          {pending.map(payCard)}
        </section>
      )}
      {await group("Иштеп жатам", mine.filter((o) => o.taken_by === s.id), "Азыр колуңузда иш жок")}
      {await group("Кабыл алуу керек", mine.filter((o) => !o.taken_by), "Жаңы иш жок")}
      {await group("Бүтүргөнүм", passed)}
      {payer && rest.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Менин акым (DTF)</h2>
          {rest.map(payCard)}
        </section>
      )}
      {await group("Башкалар алган", mine.filter((o) => o.taken_by && o.taken_by !== s.id))}
    </div>
  );
}

const num = "block w-28 min-h-11 rounded-lg border px-2 text-base";
/** Печатник: кеткен кагаз/пленка сөзсүз; DTFте ким жабыштырганын тандайт. */
function PrintFields({ o, me, cals }: { o: Order; me: { id: number; name: string }; cals: { id: number; name: string }[] }) {
  const dtf = (o as SyncOrder).method === "DTF";
  const film = dtf && (o as SyncOrder).unit === "meter";
  return (
    <div className="rounded-lg border-2 border-emerald-200 bg-emerald-50 p-3 space-y-2">
      <p className="font-semibold">📏 Кеткен материал (сөзсүз)</p>
      <div className="flex flex-wrap gap-2">
        <label className="text-sm">{film ? "Басылган пленка, м (кардар ушуну төлөйт)" : dtf ? "DTF пленка, м" : "Кагаз, м"}<input name={dtf ? "use_film" : "use_paper"} type="number" min="0.01" step="0.01" inputMode="decimal" required className={num} /></label>
        <label className="text-sm">Брак, м<input name="use_waste" type="number" min="0" step="0.01" inputMode="decimal" className={num} /></label>
      </div>
      <input name="use_reason" maxLength={300} placeholder="Брак болсо, себеби" className="w-full min-h-11 rounded-lg border px-3 text-base" />
      {film && <p className="text-sm text-slate-600">Кардар пленка бойдон алат. Так метрди жазыңыз: сумма ошону менен эсептелет.</p>}
      {dtf && !film && <PressPick people={[{ id: me.id, name: `Өзүм (${me.name})` }, ...cals]} filmOnly={(o as SyncOrder).unit === "meter"} />}
    </div>
  );
}
/** Каландрчы: печатниктин кагазы жеттиби — текшерет. Жетпесе же брак болсо, заказ печатникке кайтат. */
function CalFields() {
  return (
    <fieldset className="rounded-lg border-2 border-amber-200 bg-amber-50 p-3 space-y-1">
      <legend className="font-semibold px-1">Печатниктин кагазы</legend>
      {([["ok", "✅ Жетти"], ["short", "⚠️ Кездемеге жетпей калды"], ["waste", "❌ Брак болуп калды"]] as const).map(([v, t]) => (
        <label key={v} className="flex items-center gap-3 min-h-11 text-base"><input type="radio" name="check" value={v} required className="size-5" />{t}</label>
      ))}
      <p className="text-sm text-slate-600 pt-1">Жетпесе же брак болсо — канчасы кайра басылышы керек:</p>
      <div className="flex flex-wrap gap-2">
        <label className="text-sm">Метр<input name="chk_m" type="number" min="0" step="0.01" inputMode="decimal" className={num} /></label>
        <label className="text-sm flex-1 min-w-40">Размер жана деталь (крой болсо)<input name="chk_sizes" maxLength={300} placeholder="M — арты 2, L — жең 1" className="block w-full min-h-11 rounded-lg border px-2 text-base" /></label>
      </div>
      <p className="text-xs text-slate-500">Жетпесе же брак болсо, заказ печатникке кайтат. Ал кайра басып бүткөндө сизге кайра келет.</p>
    </fieldset>
  );
}

/** Печатник: DTF жабыштырылып жатат — ким санын жазды, ким жаза элек. */
async function PressStatus({ id }: { id: number }) {
  const list = await sharesFor(id);
  return (
    <div className="rounded-lg bg-sky-50 border border-sky-200 px-3 py-2">
      <p className="font-semibold">🧷 Жабыштырылып жатат</p>
      {list.map((x) => <p key={x.staff_id}>{x.qty != null ? "✅" : "⏳"} {x.name}{x.qty != null ? ` — ${x.qty} даана` : " — санын жаза элек"}</p>)}
      <p className="text-xs text-slate-500">Баары жазганда заказ өзү менеджерге өтөт.</p>
    </div>
  );
}
