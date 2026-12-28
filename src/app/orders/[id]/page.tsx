import Link from "next/link";
import { notFound } from "next/navigation";
import FileGrid from "@/components/FileGrid";
import FilePicker from "@/components/FilePicker";
import FileUpload from "@/components/FileUpload";
import { DueTag, PayTag } from "@/components/OrderTags";
import SubmitButton from "@/components/SubmitButton";
import { fmtTime } from "@/components/labels";
import { contactFiles, designsOf, orderFiles, type FileRow } from "@/lib/files";
import { ensurePrintLink, getEvents, getOrder } from "@/lib/orders";
import PrintLink from "@/components/PrintLink";
import { WORK, dayPlus, dm, nextStage, som, stageLabel } from "@/lib/stages";
import { addPayment, attachFromChat, detachFile, giveOrder, managerNote, savePrintLink, sendToClient, step } from "../actions";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }>;
}) {
  await ensurePrintLink().catch(() => undefined);
  const o = await getOrder(Number((await params).id));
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

  return (
    <div className="h-full overflow-y-auto p-4 md:p-8">
      <div className="max-w-2xl space-y-4">
        <Link href="/orders" className="text-sm text-emerald-700">← Такта</Link>
        {msg && <p className="rounded-lg bg-amber-100 text-amber-900 px-3 py-2 text-sm">{msg}</p>}
        <section className={box}>
          <h1 className="text-2xl font-bold">№{o.id} · {o.client}</h1>
          <p>{o.what}, {o.qty}</p>
          {o.phone && <p className="text-sm"><a className="text-emerald-700" href={o.contact_id ? `/c/${o.contact_id}` : `https://wa.me/${o.phone}`}>+{o.phone}</a></p>}
          <div className="flex flex-wrap gap-2"><DueTag o={o} /><PayTag o={o} /></div>
          <ol className="flex flex-wrap gap-1.5 text-xs">
            {o.route.map((k, i) => (
              <li key={k} className={`rounded-md px-2 py-1 ${i < at || o.stage === "done" ? "bg-green-100 text-green-800" : i === at ? "bg-emerald-700 text-white font-bold" : "bg-slate-100 text-slate-600"}`}>{stageLabel(k)}</li>
            ))}
          </ol>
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
                  {o.stage === "approve" ? "Макбул" : WORK[o.stage] ? `${WORK[o.stage]} деп белгилөө` : to === "design" ? "Дизайнга бер" : "Печатка бер"}
                </SubmitButton>
              </form>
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
          <PrintLink link={o.print_link} />
          {open && (
            <form action={savePrintLink.bind(null, o.id)} className="flex flex-wrap gap-2 items-end">
              <label className="flex-1 min-w-60 text-sm">Печать файлы кайда сакталган (шилтеме же папканын жолу)
                <input name="link" defaultValue={o.print_link ?? ""} maxLength={1000} placeholder="Мисалы, https://drive.google.com/… же D:\Печать\№4" className="mt-1 w-full min-h-11 rounded-lg border bg-white px-3 text-base" />
              </label>
              <SubmitButton plain>Сактоо</SubmitButton>
            </form>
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
          {left > 0 && o.stage === "done" && (
            <form action={addPayment.bind(null, o.id)} className="flex gap-2 items-end">
              <label className="flex-1 text-sm">Карыз төлөндү, сом<input name="sum" type="number" min="1" max={left} required className={input} /></label>
              <SubmitButton>Кошуу</SubmitButton>
            </form>
          )}
        </section>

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
