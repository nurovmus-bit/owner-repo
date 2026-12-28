import SubmitButton from "@/components/SubmitButton";
import { sql } from "@/lib/db";
import { staffUrl, type Staff } from "@/lib/orders";
import { ROLES } from "@/lib/stages";
import { attempt, ensureSync, syncReady, tamgaWorkers, type TWorker } from "@/lib/sync";
import { addStaff, createTemplates, linkTamga, removeStaff, renewLink } from "./actions";

export const dynamic = "force-dynamic";

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  await ensureSync().catch(() => undefined);
  const staff = await sql<(Staff & { tamga_worker_id?: string | null })[]>`SELECT * FROM staff WHERE active ORDER BY role, id`;
  const tamgaOn = (await syncReady().catch(() => ({ tamga: false }))).tamga;
  const [workers, wErr] = tamgaOn ? await attempt(tamgaWorkers, [] as TWorker[]) : [[] as TWorker[], ""];
  const input = "mt-1 w-full min-h-11 rounded-lg border bg-white px-3 text-base";
  const box = "bg-white rounded-2xl p-5 space-y-3 text-sm";
  return (
    <div className="h-full overflow-y-auto p-4 md:p-8">
      <div className="max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold">Кызматкерлер</h1>
        {msg && <p className="rounded-lg bg-white border px-3 py-2 text-sm whitespace-pre-wrap break-words">{msg}</p>}
        <form action={addStaff} className={box}>
          <div className="grid sm:grid-cols-3 gap-3">
            <label>Аты<input name="name" required className={input} /></label>
            <label>Кызматы<select name="role" className={input}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>WhatsApp номери<input name="phone" type="tel" required placeholder="0700 …" className={input} /></label>
          </div>
          <SubmitButton>Кошуу</SubmitButton>
        </form>
        {staff.map((s) => (
          <section key={s.id} className={box}>
            <div><b className="text-base">{s.name}</b> · {ROLES[s.role]} · +{s.wa_id}</div>
            {s.role !== "mgr" && (
              <label className="block">Жеке шилтемеси (өзүнө гана жибериңиз)<input readOnly value={staffUrl(s)} className={input} /></label>
            )}
            {(s.role === "print" || s.role === "cal") && workers.length > 0 && (
              <form action={linkTamga.bind(null, s.id)} className="flex flex-wrap gap-2 items-end">
                <label className="flex-1 min-w-48">Тамгадагы кызматкер (DTF акысы ушул кишиге жазылат)
                  <select name="worker" defaultValue={s.tamga_worker_id ?? ""} className={input}>
                    <option value="">Байланган эмес</option>
                    {workers.map((w) => <option key={w.id} value={w.id}>{w.name}{w.rate ? ` · ${w.rate} сом` : ""}</option>)}
                  </select>
                </label>
                <SubmitButton plain>Сактоо</SubmitButton>
              </form>
            )}
            {(s.role === "print" || s.role === "cal") && wErr && <p className="text-red-700">Тамганын кызматкерлери ачылган жок: {wErr}</p>}
            <div className="flex flex-wrap gap-2">
              {s.role !== "mgr" && <form action={renewLink.bind(null, s.id)}><SubmitButton plain>Шилтемени алмаштыруу</SubmitButton></form>}
              <form action={removeStaff.bind(null, s.id)}><SubmitButton plain>Өчүрүү</SubmitButton></form>
            </div>
          </section>
        ))}
        <form action={createTemplates} className={box}>
          <h2 className="font-bold text-lg">WhatsApp шаблондору</h2>
          <p>Кызматкер же кардар ботко 24 саат жазбаса, кабар Meta бекиткен шаблон менен гана кетет. Баскычты басыңыз (бар болгондору кайталанбайт); Meta текшергенден кийин абалын «Шаблондор» бөлүмүнөн көрөсүз.</p>
          <SubmitButton plain>Шаблондорду бекитүүгө жөнөтүү</SubmitButton>
        </form>
      </div>
    </div>
  );
}
