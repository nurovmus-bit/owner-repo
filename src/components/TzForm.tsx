"use client";

import { useState } from "react";
import SubmitButton from "@/components/SubmitButton";
import { PLACES, TZ_KINDS, tzFields, type Tz } from "@/lib/tz";

/** ТЗнин талаалары (форманын ичинде): иштин түрүн тандаса, ошол түрдүн талаалары чыгат. */
export function TzFields({ tz, link, defKind }: { tz: Tz; link: string; defKind: string }) {
  const [kind, setKind] = useState(tz.kind || defKind);
  const [on, setOn] = useState<Record<number, boolean>>(() => Object.fromEntries(PLACES.map((_, i) => [i, tz[`p${i}_on`] === "1"])));
  const input = "mt-1 w-full min-h-11 rounded-lg border bg-white px-3 text-base font-normal";
  const seg = (x: boolean) => `min-h-11 px-3 rounded-lg text-sm ${x ? "bg-white border-2 border-emerald-700 font-semibold" : "text-slate-600"}`;
  return (
    <div className="space-y-3 text-sm">
      <input type="hidden" name="tz_kind" value={kind} />
      <div className="flex flex-wrap gap-1 bg-slate-100 rounded-xl p-1">
        {TZ_KINDS.map((k) => <button type="button" key={k.v} onClick={() => setKind(k.v)} className={seg(kind === k.v)}>{k.t}</button>)}
      </div>
      {tzFields(kind).map((f) => {
        const name = `tz_${f.k}`;
        const dv = f.k === "link" ? link : tz[f.k] ?? "";
        if (f.type === "places") return (
          <fieldset key={f.k} className="space-y-1">
            <legend className="font-semibold">{f.t}</legend>
            <div className="grid sm:grid-cols-2 gap-2">
              {PLACES.map((p, i) => (
                <div key={p} className={`flex items-center gap-2 rounded-lg border px-3 min-h-12 ${on[i] ? "bg-emerald-50 border-emerald-300" : ""}`}>
                  <label className="flex items-center gap-2 flex-1 min-h-11 text-base">
                    <input type="checkbox" name={`tz_p${i}_on`} value="1" checked={on[i]} onChange={(e) => setOn((x) => ({ ...x, [i]: e.target.checked }))} className="size-5" />
                    {i === 6 && on[i]
                      ? <input name="tz_p6_name" defaultValue={tz.p6_name ?? ""} maxLength={40} placeholder="Кайсы жер" className="w-28 min-h-9 rounded border px-2" />
                      : p}
                  </label>
                  {on[i] && <input name={`tz_p${i}_size`} defaultValue={tz[`p${i}_size`] ?? ""} maxLength={40} placeholder="25×30 см" className="w-28 min-h-9 rounded border px-2 text-base font-mono" />}
                </div>
              ))}
            </div>
          </fieldset>
        );
        if (f.type === "multi") return (
          <fieldset key={f.k} className="space-y-1">
            <legend className="font-semibold">{f.t}</legend>
            <div className="flex flex-wrap gap-x-5">
              {f.opts!.map((o) => (
                <label key={o} className="flex items-center gap-2 min-h-11 text-base"><input type="checkbox" name={name} value={o} defaultChecked={dv.split(", ").includes(o)} className="size-5" />{o}</label>
              ))}
            </div>
          </fieldset>
        );
        if (f.type === "choice") return (
          <fieldset key={f.k} className="space-y-1">
            <legend className="font-semibold">{f.t}</legend>
            <div className="flex flex-wrap gap-x-5">
              {f.opts!.map((o) => (
                <label key={o} className="flex items-center gap-2 min-h-11 text-base"><input type="radio" name={name} value={o} defaultChecked={dv === o} className="size-5" />{o}</label>
              ))}
            </div>
          </fieldset>
        );
        return (
          <label key={`${kind}-${f.k}`} className="block font-semibold">{f.t}
            {f.type === "area"
              ? <textarea name={name} defaultValue={dv} rows={3} maxLength={2000} placeholder={f.ph} className={input + " py-2"} />
              : <input name={name} defaultValue={dv} maxLength={f.k === "link" ? 1000 : 300} placeholder={f.ph} className={input} />}
          </label>
        );
      })}
    </div>
  );
}

/** Заказ барагында ТЗни өзүнчө сактоо. */
export default function TzForm({ action, tz, link, defKind }: { action: (f: FormData) => void; tz: Tz; link: string; defKind: string }) {
  return (
    <form action={action} className="space-y-3">
      <TzFields tz={tz} link={link} defKind={defKind} />
      <SubmitButton>ТЗни сактоо</SubmitButton>
    </form>
  );
}
