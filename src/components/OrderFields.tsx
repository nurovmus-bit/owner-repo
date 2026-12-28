"use client";

import { useEffect, useState } from "react";
import { defaultStages } from "@/lib/sync-shared";

type Opt = { v: string; t: string; route: string };
type Stock = { id: string; label: string; qty: number };
type Flag = { v: string; t: string; price: number | null };
type Worker = { id: number; name: string; rate: number };

const fmt = (x: number) => `${Math.round(x).toLocaleString("ru-RU")} сом`;

/** Заказдын негизги бөлүгү, Тамганын «Новый заказ» формасынын тартиби менен + биздин этаптар. */
export default function OrderFields({ methods, stock, flags, init, stockErr, flagErr, design, workers, what, children }: {
  design: boolean; methods: Opt[]; stock: Stock[]; flags: Flag[]; workers: Worker[]; what: string;
  init: { method: string; n: string; price: string };
  stockErr?: string; flagErr?: string; children?: React.ReactNode;
}) {
  const [method, setMethod] = useState(init.method);
  const [n, setN] = useState(init.n);
  const [price, setPrice] = useState(init.price);
  const [cost, setCost] = useState("");
  const [hint, setHint] = useState<{ cost: number; date?: string } | null>(null);
  const [unit, setUnit] = useState("piece");
  const [stockId, setStockId] = useState("");
  const [pay, setPay] = useState<Record<number, { on: boolean; rate: string }>>({});
  const routeOf = (v: string) => methods.find((m) => m.v === v)?.route ?? "dtf";
  const [st, setSt] = useState<{ design: boolean; approve?: boolean; print: boolean; cal: boolean; sew: boolean }>({ design, ...defaultStages(routeOf(init.method)) });
  const pick = (v: string) => {
    setMethod(v);
    const r = routeOf(v);
    setSt((x) => ({ design: r === "design" ? true : x.design, approve: r === "design" ? true : x.approve, ...defaultStages(r) }));
  };
  const meter = method === "DTF" || method === "Сублимация";
  const u = meter ? unit : "piece";
  const dtf = method === "DTF";

  // «Из прошлого заказа»: Тамгадагы акыркы себестоимость ушул ыкма жана бирдик боюнча
  useEffect(() => {
    if (!method || method === "flag") return;
    let live = true;
    fetch(`/api/tamga-cost-hint?method=${encodeURIComponent(method === "design" ? "DTF" : method)}&unit=${u}`)
      .then((r) => r.json()).then((r) => { if (live) { setHint(r.cost != null ? r : null); if (r.cost != null) setCost((c) => c || String(r.cost)); } })
      .catch(() => live && setHint(null));
    return () => { live = false; };
  }, [method, u]);

  const q = Number(n) || 0;
  const total = Math.round(q * (Number(price) || 0));
  const costTotal = Math.round(q * (Number(cost) || 0));
  const workTotal = dtf ? workers.reduce((s, w) => s + (pay[w.id]?.on ? q * (Number(pay[w.id]?.rate ?? w.rate) || 0) : 0), 0) : 0;
  const picked = stock.find((s) => s.id === stockId);
  const input = "mt-1 w-full min-h-11 rounded-lg border bg-white px-3 text-base";
  const seg = (on: boolean) => `min-h-11 px-3 rounded-lg text-base ${on ? "bg-white border-2 border-emerald-700 font-semibold" : "text-slate-600"}`;
  return (
    <>
      <fieldset className="space-y-1">
        <legend className="font-semibold">Метод</legend>
        <input type="hidden" name="method" value={method} />
        <div className="flex flex-wrap gap-1 bg-slate-100 rounded-xl p-1">
          {methods.map((m) => (
            <button type="button" key={m.v} onClick={() => pick(m.v)} className={seg(method === m.v)}>{m.t}</button>
          ))}
        </div>
      </fieldset>

      {method === "flag" && (
        <label className="block">Желектин түрү жана өлчөмү
          {flags.length ? (
            <select name="flag" required className={input} defaultValue=""
              onChange={(e) => { const f = flags.find((x) => x.v === e.target.value); if (f?.price && !price) setPrice(String(f.price)); }}>
              <option value="" disabled>Тандаңыз</option>
              {flags.map((f) => <option key={f.v} value={f.v}>{f.t}{f.price ? ` · ${f.price} сом` : ""}</option>)}
            </select>
          ) : <p className="mt-1 rounded-lg bg-amber-100 text-amber-900 px-3 py-2 text-sm">Блокноттон желектердин тизмеси келген жок{flagErr ? `: ${flagErr}` : ""}. Заказ ачылат, бирок блокнотко жөнөтүү үчүн кийин түрүн тандоо керек.</p>}
        </label>
      )}

      <label className="block">Кол-во ({u === "meter" ? "м" : "шт"})
        <input name="n" type="number" min="1" max="1000000" step="1" required value={n} onChange={(e) => setN(e.target.value)} className={input} />
      </label>
      <label className="block">Цена (сом/{u === "meter" ? "м" : "шт"})
        <input name="price" type="number" min="0" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} className={input} />
      </label>
      {method !== "flag" && (
        <label className="block">Себестоимость (сом/{u === "meter" ? "м" : "шт"})
          <input name="cost" type="number" min="0" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Бош калса, Тамга өзү коёт" className={input} />
          {hint && <span className="block mt-1 text-xs text-slate-500">Из прошлого заказа: {hint.cost} сом{hint.date ? ` (${hint.date.split("-").reverse().join(".")})` : ""}</span>}
        </label>
      )}
      <label className="block">Изделие
        <input name="what" required defaultValue={what} placeholder="Например: футболка белая" className={input} />
      </label>
      {dtf && (
        <label className="block">Даяр футболка складдан (кардардын өз кийими болсо, бош калтырыңыз)
          {stock.length ? (
            <select name="stock" value={stockId} onChange={(e) => setStockId(e.target.value)} className={input}>
              <option value="">Жок, кардардын өз кийими же кездеме</option>
              {stock.map((s) => <option key={s.id} value={s.id}>{s.label} · калды {s.qty}</option>)}
            </select>
          ) : <p className="mt-1 text-sm text-slate-500">{stockErr ? `Тамганын склады ачылган жок: ${stockErr}` : "Складда футболка жок"}</p>}
          {picked && q > picked.qty && <p className="mt-1 rounded-lg bg-amber-100 text-amber-900 px-3 py-2 text-sm">⚠️ Складда {picked.qty} гана калды, сиз {n} жаздыңыз</p>}
          {picked && <input type="hidden" name="stock_label" value={picked.label} />}
        </label>
      )}

      <div className="rounded-xl border-2 border-dashed border-slate-300 p-4 space-y-1 text-base">
        <p className="font-semibold">Расчёт заказа <span className="font-normal text-slate-500">(примерно)</span></p>
        <p className="flex justify-between"><span>Сумма заказа</span><span>{fmt(total)}</span></p>
        {method !== "flag" && <p className="flex justify-between"><span>Себестоимость</span><span>{fmt(costTotal)}</span></p>}
        {workTotal > 0 && <p className="flex justify-between"><span>Работникам</span><span>{fmt(workTotal)}</span></p>}
        {method !== "flag" && <p className="flex justify-between font-bold"><span>Прибыль</span><span>{fmt(total - costTotal - workTotal)}</span></p>}
      </div>

      <fieldset className="space-y-1">
        <legend className="font-semibold">Единица измерения</legend>
        <input type="hidden" name="unit" value={u} />
        <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-xl p-1">
          <button type="button" onClick={() => setUnit("piece")} className={seg(u === "piece")}>Штука</button>
          <button type="button" disabled={!meter} onClick={() => setUnit("meter")} className={`${seg(u === "meter")} disabled:opacity-40`}>Метр</button>
        </div>
      </fieldset>
      <p className="rounded-xl border px-4 py-3 flex justify-between text-base"><span className="tracking-widest text-slate-500">ИТОГО</span><span>Приход: <b className="text-emerald-700">{fmt(total)}</b></span></p>

      {dtf && workers.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="font-semibold">Работники (сдельная)</legend>
          <div className="rounded-xl border divide-y">
            {workers.map((w) => {
              const p = pay[w.id] ?? { on: false, rate: String(w.rate || "") };
              const set = (x: Partial<typeof p>) => setPay((all) => ({ ...all, [w.id]: { ...p, ...x } }));
              return (
                <div key={w.id} className="flex items-center gap-3 px-3 py-2">
                  <label className="flex items-center gap-3 min-h-11 flex-1 text-base">
                    <input type="checkbox" name={`w_${w.id}`} checked={p.on} onChange={(e) => set({ on: e.target.checked })} className="size-5" />{w.name}
                  </label>
                  <input name={`wr_${w.id}`} type="number" min="0" step="0.01" value={p.rate} onChange={(e) => set({ rate: e.target.value })}
                    placeholder="Ставка за шт" className="w-28 min-h-11 rounded-lg border px-2 text-base" />
                  <span className="w-20 text-right text-slate-600">{fmt(p.on ? q * (Number(p.rate) || 0) : 0)}</span>
                </div>
              );
            })}
          </div>
          <p className="flex justify-between px-1"><span className="tracking-widest text-slate-500">ВСЕГО РАБОТНИКАМ</span><b>{fmt(workTotal)}</b></p>
          <p className="text-xs text-slate-500">Белгилебесеңиз, печатник жана каландрчы акысын өз барагынан жазат. Белгиленген кызматкердин акысы кайра жазылбайт.</p>
        </fieldset>
      )}

      <fieldset className="space-y-1">
        <legend className="font-semibold">Кайсы этаптардан өтөт</legend>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4">
          {([["design", "Дизайн"], ["approve", "Макетти бекитүү"], ["print", "Печать"], ["cal", "Каландр"], ["sew", "Тигүү"]] as const).map(([k, t]) => {
            const val = k === "approve" ? st.approve ?? st.design : st[k];
            return (
              <label key={k} className="flex items-center gap-3 min-h-11 text-base">
                <input type="checkbox" name={k} checked={val} onChange={(e) => setSt((x) => ({ ...x, [k]: e.target.checked, ...(k === "design" ? { approve: e.target.checked } : {}) }))} className="size-5" />{t}
              </label>
            );
          })}
        </div>
        <p className="text-xs text-slate-500">Керек эмес этаптын белгисин алып салыңыз: заказ ал кызматкерге барбай, түз кийинкисине өтөт.</p>
      </fieldset>
      {children}
    </>
  );
}
