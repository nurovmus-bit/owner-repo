import Link from "next/link";
import { notFound } from "next/navigation";
import FileGrid from "@/components/FileGrid";
import FilePicker from "@/components/FilePicker";
import FileUpload from "@/components/FileUpload";
import { DueBar, DueTag, PayTag } from "@/components/OrderTags";
import SubmitButton from "@/components/SubmitButton";
import { fmtTime } from "@/components/labels";
import { contactFiles, designsOf, orderFiles, type FileRow } from "@/lib/files";
import { ensurePrintLink, getEvents, sharesFor, usageFor, usageSummary } from "@/lib/orders";
import TzForm from "@/components/TzForm";
import TzView from "@/components/TzView";
import { defaultTzKind, tzFilled } from "@/lib/tz";
import { getSetting, sql } from "@/lib/db";
import { PAY_METHODS, getSyncOrder, methodLabel, payFor, syncReady } from "@/lib/sync";
import { WORK, dayPlus, dm, nextStage, som, stageLabel } from "@/lib/stages";
import { addPayment, attachFromChat, detachFile, giveOrder, managerNote, managerPay, refreshPaid, resync, saveTz, sendToClient, setRoute, jumpTo, skipStage, step } from "../actions";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }>;
}) {
  await ensurePrintLink().catch(() => undefined);
  const o = await getSyncOrder(Number((await params).id));
  if (!o) notFound();
  const { msg } = await searchParams;
  const events = await getEvents(o.id);
  const files = await orderFiles(o.id);
  const chat = o.contact_id ? (await contactFiles(o.contact_id)).filter((f) => !files.some((x) => x.id === f.id)) : [];
  const vers = [...new Set(files.filter((f) => f.ver).map((f) => f.ver))];
  const ready = designsOf(files, o.ver).length > 0;
  const sent = o.sent_ver === o.ver;
  const open = o.stage !== "done";
  const remove = open ? (f: FileRow) => (
    <form action={detachFile.bind(null, o.id, f.id)}><button className="min-h-9 px-2 text-slate-600">Алып салуу</button></form>
  ) : undefined;
  const left = o.total - o.paid;
  const at = o.route.indexOf(o.stage);
  const input = "mt-1 w-full min-h-11 rounded-lg border bg-white px-3 text-base";
  const box = "bg-white rounded-2xl p-5 space-y-3";
  const to = nextStage(o.route, o.stage);
  const conn = await syncReady().catch(() => ({ tamga: false, notebook: false }));
  const isFlag = o.method === "flag";
  const where = isFlag ? "блокнот бот" : "Тамга";
  const linked = Boolean(o.method) && (isFlag ? conn.notebook : conn.tamga);
  const pays = o.method === "DTF" ? await payFor(o.id) : [];
  const usage = await usageFor(o.id);
  const shares = o.method === "DTF" ? await sharesFor(o.id) : [];
  const sum = usageSummary(usage);
  // Себестоимость сунушу: печатник жазган метр × жөндөөлөрдөгү 1 метрдин наркы ÷ заказдын саны
  const [fc, pc] = [Number(await getSetting("film_cost_m", "")) || 0, Number(await getSetting("paper_cost_m", "")) || 0];
  const fm = usage.filter((u) => !u.result).reduce((a, u) => a + (u.film ?? 0), 0);
  const pm = usage.filter((u) => !u.result).reduce((a, u) => a + (u.paper ?? 0), 0);
  const costAll = Math.round((fm * fc + pm * pc) * 100) / 100;
  const units = o.meters != null ? Number(o.meters) : o.n ?? 0;
  const costHint = costAll && units ? Math.round((costAll / units) * 100) / 100 : null;
  const unitName = o.unit === "meter" ? "1 м" : "1 даана";
  const useBox = (
    <div className="rounded-lg bg-slate-100 px-3 py-2 text-sm space-y-1">
      <p><b>📏 Кеткен материал:</b> {sum.used || <span className="text-slate-500">печатник жаза элек</span>}</p>
      {sum.checks.map((c, i) => <p key={i}>Каландр — {c}</p>)}
      {usage.length > 0 && <ul className="text-xs text-slate-600">{usage.map((u) => <li key={u.id}>{fmtTime(u.created_at)} · {u.who}{u.reason ? ` · брак: ${u.reason}` : ""}</li>)}</ul>}
    </div>
  );
  const payStaff = o.method === "DTF" ? await sql<{ id: number; name: string }[]>`SELECT id, name FROM staff WHERE active AND role IN ('print', 'cal') ORDER BY name` : [];

  return (
    <div className="h-full overflow-y-auto p-4 md:p-8">
      <div className="max-w-2xl space-y-4">
        <Link href="/orders" className="text-sm text-emerald-700">← Такта</Link>
        {msg && <p className="rounded-lg bg-amber-100 text-amber-900 px-3 py-2 text-sm">{msg}</p>}
        <section className={box}>
          <h1 className="text-2xl font-bold">№{o.id} · {o.client}</h1>
          <p>{o.what}, {o.qty}</p>
          {o.method && (
            <p className="text-sm text-slate-600">
              {methodLabel(o.method)}{o.flag_kind ? ` · ${o.flag_kind} ${o.flag_size ?? ""}` : ""}
              {o.price != null ? ` · ${o.unit === "meter" ? "1 м" : "1 даана"}: ${Number(o.price)} сом` : ""}
              {o.stock_label ? ` · 👕 складдан: ${o.stock_label}` : ""}
            </p>
          )}
          {linked && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {o.sync_err
                ? <span className="rounded-md bg-red-100 text-red-800 px-2 py-1">{where}: {o.sync_err}</span>
                : isFlag
                  ? <span className="rounded-md bg-slate-100 px-2 py-1">{o.nb_id ? `✅ Блокнотко жазылды${o.nb_number ? ` · ${o.nb_number}` : ""}` : "Блокнотко тапшырганда кетет"}</span>
                  : <span className="rounded-md bg-slate-100 px-2 py-1">{o.tamga_id ? "✅ Тамгада бар" : "Тамгага жөнөтүлө элек"}</span>}
              {(o.sync_err || (!isFlag && !o.tamga_id) || (isFlag && o.stage === "done" && !o.nb_id)) && (
                <form action={resync.bind(null, o.id)}><SubmitButton plain>Кайра жөнөтүү</SubmitButton></form>
              )}
            </div>
          )}
          {o.phone && <p className="text-sm"><a className="text-emerald-700" href={o.contact_id ? `/c/${o.contact_id}` : `https://wa.me/${o.phone}`}>+{o.phone}</a></p>}
          <div className="flex flex-wrap gap-2"><DueTag o={o} /><PayTag o={o} /></div>
          <DueBar o={o} />
          <ol className="flex flex-wrap gap-1.5 text-xs">
            {o.route.map((k, i) => (
              <li key={k} className={`rounded-md px-2 py-1 ${i < at || o.stage === "done" ? "bg-green-100 text-green-800" : i === at ? "bg-emerald-700 text-white font-bold" : "bg-slate-100 text-slate-600"}`}>{stageLabel(k)}</li>
            ))}
          </ol>
          {o.stage !== "done" && (
            <details className="rounded-lg border border-slate-200 text-sm">
              <summary className="px-3 py-2 min-h-11 flex items-center cursor-pointer text-emerald-800 font-medium">✏️ Этаптарды өзгөртүү же түз өткөрүү</summary>
              <div className="px-3 pb-3 space-y-4">
                <form action={setRoute.bind(null, o.id)} className="space-y-2">
                  <div className="grid grid-cols-2 gap-x-4">
                    {(["design", "approve", "print", "cal", "sew"] as const).map((k) => (
                      <label key={k} className="flex items-center gap-3 min-h-11 text-base">
                        <input type="checkbox" name={k} defaultChecked={o.route.includes(k)} className="size-5" />{stageLabel(k)}
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500">Азыркы этапты өчүрсөңүз, заказ кийинки белгиленген этапка өтөт.</p>
                  <SubmitButton plain>Этаптарды сактоо</SubmitButton>
                </form>
                <form action={jumpTo.bind(null, o.id)} className="flex flex-wrap gap-2 items-end">
                  <label className="flex-1 min-w-40">Түз өткөрүү
                    <select name="to" required defaultValue="" className="mt-1 w-full min-h-11 rounded-lg border bg-white px-3 text-base">
                      <option value="" disabled>Этапты тандаңыз</option>
                      {o.route.filter((k) => k !== "done" && k !== o.stage).map((k) => <option key={k} value={k}>{stageLabel(k)}</option>)}
                    </select>
                  </label>
                  <SubmitButton plain>Өткөрүү</SubmitButton>
                </form>
              </div>
            </details>
          )}
          {WORK[o.stage] && <p className="text-sm text-slate-600">{o.taken_name ? `${o.taken_name} иштеп жатат` : "Кызматкер кабыл ала элек"}</p>}
          {o.stage === "approve" && (
            <p className="text-sm font-semibold">
              {!ready ? "Макет жүктөлө элек" : o.fix_at ? "Кардар оңдоону сурады, эмнени экенин жазганын күтүп жатабыз"
                : sent ? `Кардарга ${o.sent_at ? fmtTime(o.sent_at) : ""} жөнөтүлдү, жообун күтүп жатабыз` : `${o.ver}-вариант кардарга жөнөтүлө элек`}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {o.stage === "approve" && ready && (
              <form action={sendToClient.bind(null, o.id)}><SubmitButton plain={sent}>{sent ? "Кардарга кайра жөнөтүү" : "Кардарга жөнөтүү"}</SubmitButton></form>
            )}
            {to && o.stage !== "ready" && (
              <form action={step.bind(null, o.id, o.stage, "next")}>
                <SubmitButton plain={Boolean(WORK[o.stage]) || o.stage === "approve"}>
                  {o.stage === "approve" ? "Макбул" : WORK[o.stage] ? `${WORK[o.stage]} деп белгилөө` : `«${stageLabel(to)}» этабына бер`}
                </SubmitButton>
              </form>
            )}
            {(WORK[o.stage] || o.stage === "approve") && (
              <form action={skipStage.bind(null, o.id, o.stage)}><SubmitButton plain>⏭ Бул этапты өткөрүп жиберүү</SubmitButton></form>
            )}
            {at > 0 && <form action={step.bind(null, o.id, o.stage, "back")}><SubmitButton plain>Мурунку этапка кайтаруу</SubmitButton></form>}
          </div>
          {o.stage === "approve" && (
            <form action={step.bind(null, o.id, o.stage, "fix")} className="flex gap-2">
              <input name="text" required aria-label="Эмнени оңдоо керек" placeholder="Эмнени оңдоо керек" className={input + " mt-0"} />
              <SubmitButton plain>Дизайнерге кайтаруу</SubmitButton>
            </form>
          )}
        </section>

        <section id="tz" className={`${box} ${open && !tzFilled(o.tz) ? "ring-2 ring-amber-400" : ""}`}>
          <div className="flex justify-between items-center gap-2">
            <h2 className="font-bold text-lg">📋 Тапшырма (ТЗ)</h2>
            <span className={`text-xs rounded-full px-3 py-1 ${tzFilled(o.tz) ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>{tzFilled(o.tz) ? "толтурулду" : "толтурулган жок"}</span>
          </div>
          <p className="text-xs text-slate-500">Печатник, дизайнер, каландрчы жана тигүүчү ушуну өз барагында эң жогоруда көрөт, WhatsApp кабарына да кыскача кошулат.</p>
          {open
            ? <TzForm action={saveTz.bind(null, o.id)} tz={o.tz ?? {}} link={o.print_link ?? ""} defKind={defaultTzKind(o.method, o.unit)} />
            : <TzView tz={o.tz} link={o.print_link} />}
          {usage.length > 0 && useBox}
        </section>

        <section className={box}>
          <h2 className="font-bold text-lg">Сүрөттөр жана макет</h2>
          {vers.map((v) => (
            <div key={v} className="space-y-2">
              <h3 className="text-sm font-semibold">{v}-вариант{v === o.ok_ver ? ", бекитилген" : v === o.ver ? "" : ", эски"}</h3>
              <FileGrid files={designsOf(files, v)} base="/files" action={remove} />
              {files.some((f) => f.kind === "print" && f.ver === v) && <p className="text-sm text-slate-600">Печать файлдары (кардарга кетпейт)</p>}
              <FileGrid files={files.filter((f) => f.kind === "print" && f.ver === v)} base="/files" action={remove} />
            </div>
          ))}
          {([["ref", "Кардардан"], ["work", "Цехтен"]] as const).map(([k, t]) => files.some((f) => f.kind === k) && (
            <div key={k} className="space-y-2">
              <h3 className="text-sm font-semibold">{t}</h3>
              <FileGrid files={files.filter((f) => f.kind === k)} base="/files" action={remove} />
            </div>
          ))}
          {!files.length && <p className="text-sm text-slate-600">Азырынча файл жок</p>}
          {open && (
            <div className="flex flex-wrap gap-2">
              <FileUpload url={`/orders/${o.id}/files`} order={o.id} kind="ref" label="Кардардын сүрөтүн кошуу" plain />
              <FileUpload url={`/orders/${o.id}/files`} order={o.id} kind="design" label="Макет кошуу" accept="image/*,application/pdf" plain />
            </div>
          )}
          {open && chat.length > 0 && (
            <details>
              <summary className="min-h-11 flex items-center text-sm font-semibold text-emerald-700 cursor-pointer">Чаттагы башка сүрөттөр: {chat.length}</summary>
              <form action={attachFromChat.bind(null, o.id)} className="space-y-2">
                <FilePicker files={chat} checked={() => false} />
                <SubmitButton>Белгиленгенди кошуу</SubmitButton>
              </form>
            </details>
          )}
        </section>

        {o.stage === "ready" && (
          <form action={giveOrder.bind(null, o.id)} className={box}>
            <h2 className="font-bold text-lg">Кардарга тапшыруу</h2>
            {useBox}
            {!isFlag && (
              <label className="block text-sm">Себестоимость, сом ({unitName} үчүн) — Тамгага кетет
                <input name="cost" type="number" min="0" step="0.01" defaultValue={o.cost != null ? Number(o.cost) : costHint ?? undefined} placeholder="Бош калса, Тамга өзү коёт" className={input} />
                <span className="block mt-1 text-xs text-slate-500">
                  {costAll ? `Эсеп: ${[fm && `пленка ${fm} м × ${fc}`, pm && `кагаз ${pm} м × ${pc}`].filter(Boolean).join(" + ")} = ${costAll} сом${costHint != null ? ` → ${unitName}: ${costHint} сом` : ""}`
                    : (fc || pc) ? "Печатник метр жазган эмес — өзүңүз жазыңыз" : "1 метрдин наркын Билим базасынан коюп койсоңуз, бул жерде өзү эсептелет"}
                </span>
              </label>
            )}
            <fieldset className="flex flex-wrap gap-4 text-base">
              <legend className="text-sm font-semibold mb-1">Кантип төлөдү</legend>
              {PAY_METHODS.map((m, i) => (
                <label key={m.v} className="flex items-center gap-2 min-h-11"><input type="radio" name="pay_method" value={m.v} defaultChecked={i === 0} className="size-5" />{m.t}</label>
              ))}
            </fieldset>
            {left > 0 && (
              <div className="grid sm:grid-cols-2 gap-4 text-sm">
                <label>Азыр канча төлөдү, сом<input name="sum" type="number" min="0" max={left} required placeholder={`Калганы ${som(left)}`} className={input} /></label>
                <label>Толук төлөбөсө, карызды качан төлөйт<input name="debt_due" type="date" min={dayPlus()} className={input} /></label>
              </div>
            )}
            <SubmitButton>Тапшырылды</SubmitButton>
          </form>
        )}

        <section className={box}>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <span>Баасы<b className="block text-lg">{som(o.total)}</b></span>
            <span>Төлөндү<b className="block text-lg">{som(o.paid)}</b></span>
            <span>Калды<b className="block text-lg">{som(left)}</b></span>
          </div>
          {o.stage === "done" && left > 0 && o.debt_due && <p className="text-sm">Карызды төлөөчү күнү: {dm(o.debt_due)}</p>}
          {left > 0 && o.stage === "done" && linked && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>Карызды {isFlag ? "блокноттон («Флагга төлөм»)" : "Тамгадан (💰 Төлөм кабыл алуу)"} кабыл алыңыз.</span>
              <form action={refreshPaid.bind(null, o.id)}><SubmitButton plain>{isFlag ? "Блокноттон" : "Тамгадан"} жаңыртуу</SubmitButton></form>
            </div>
          )}
          {left > 0 && o.stage === "done" && !linked && (
            <form action={addPayment.bind(null, o.id)} className="flex gap-2 items-end">
              <label className="flex-1 text-sm">Карыз төлөндү, сом<input name="sum" type="number" min="1" max={left} required className={input} /></label>
              <SubmitButton>Кошуу</SubmitButton>
            </form>
          )}
        </section>

        {o.method === "DTF" && (
          <section className={box}>
            <h2 className="font-bold text-lg">Кызматкерлердин акысы</h2>
            {(o as { film_only?: boolean }).film_only && <p className="text-sm rounded-lg bg-slate-100 px-3 py-2">Жабыштырылбайт: кардар пленка бойдон алат</p>}
            {shares.length > 0 && (
              <div className="text-sm rounded-lg bg-slate-100 px-3 py-2">
                <b>{o.pressing ? "🧷 Жабыштырылып жатат" : "Жабыштыргандар"}:</b>{" "}
                {shares.map((x) => `${x.qty != null ? "✅" : "⏳"} ${x.name} — ${x.qty ?? "жаза элек"}`).join(" · ")} · бардыгы {shares.reduce((a, x) => a + (x.qty ?? 0), 0)}{o.n ? ` / ${o.n}` : ""}
                {o.pressing && <p className="text-xs text-slate-600 mt-1">Жазбай калган адамдын санын төмөндөгү формадан өзүңүз жазсаңыз болот — баары жазылганда заказ «Тапшырууга даяр» болот.</p>}
              </div>
            )}
            {pays.length ? (
              <ul className="text-sm divide-y">
                {pays.map((p) => (
                  <li key={p.id} className="py-2 flex justify-between gap-2">
                    <span>{p.name}: {p.qty} даана{p.rate != null ? ` × ${Number(p.rate)} сом` : " (Тамгадагы акысы менен)"}</span>
                    <span className="text-slate-500">{p.sent ? "✅ Тамгада" : "жөнөтүлө элек"}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-600">Печатник жана каландрчы өз акысын барагынан жазат.</p>}
            {payStaff.length > 0 && (
              <details>
                <summary className="min-h-11 flex items-center text-sm font-semibold text-emerald-700 cursor-pointer">Акыны жазуу же оңдоо</summary>
                <form action={managerPay.bind(null, o.id)} className="grid sm:grid-cols-4 gap-2 items-end text-sm">
                  <label className="sm:col-span-2">Кызматкер
                    <select name="staff" required className={input} defaultValue="">
                      <option value="" disabled>Тандаңыз</option>
                      {payStaff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </label>
                  <label>Саны<input name="qty" type="number" min="1" step="1" required defaultValue={o.n ?? undefined} className={input} /></label>
                  <label>1 даанага, сом<input name="rate" type="number" min="0" step="0.01" placeholder="Тамгадагы" className={input} /></label>
                  <SubmitButton plain>Сактоо</SubmitButton>
                </form>
              </details>
            )}
          </section>
        )}

        <section className={box}>
          <h2 className="font-bold text-lg">Тарыхы</h2>
          <form action={managerNote.bind(null, o.id)} className="flex gap-2">
            <input name="text" required aria-label="Эскертүү" placeholder="Цехке эскертүү" className={input + " mt-0"} />
            <SubmitButton plain>Жазуу</SubmitButton>
          </form>
          <ul className="text-sm divide-y">
            {events.map((e) => (
              <li key={e.id} className="py-2 flex gap-3"><time className="shrink-0 text-slate-500">{fmtTime(e.created_at)}</time><span className="min-w-0 break-words">{e.body}</span></li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
