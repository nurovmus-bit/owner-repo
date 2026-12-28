"use client";

import { useState } from "react";
import { defaultStages } from "@/lib/sync-shared";

type Opt = { v: string; t: string; route: string };
type Stock = { id: string; label: string; qty: number };
type Flag = { v: string; t: string; price: number | null };

/** Заказдын ыкмасы, саны, баасы: Тамгадагы форма сыяктуу. Жалпы сумма өзү эсептелет. */
export default function OrderFields({ methods, stock, flags, init, stockErr, flagErr, design }: {
  design: boolean; methods: Opt[]; stock: Stock[]; flags: Flag[];
  init: { method: string; n: string; price: string };
  stockErr?: string; flagErr?: string;
}) {
  const [method, setMethod] = useState(init.method);
  const [n, setN] = useState(init.n);
  const [price, setPrice] = useState(init.price);
  const [unit, setUnit] = useState("piece");
  const [stockId, setStockId] = useState("");
  const routeOf = (v: string) => methods.find((m) => m.v === v)?.route ?? "dtf";
  const [st, setSt] = useState({ design, ...defaultStages(routeOf(init.method)) });
  const pick = (v: string) => {
    setMethod(v);
    const r = routeOf(v);
    setSt((x) => ({ design: r === "design" ? true : x.design, ...defaultStages(r) }));
  };
  const total = Math.round((Number(n) || 0) * (Number(price) || 0));
  const meter = method === "DTF" || method === "Сублимация";
  const picked = stock.find((s) => s.id === stockId);
  const input = "mt-1 w-full min-h-11 rounded-lg border bg-white px-3 text-base";
  return (
    <>
      <fieldset className="space-y-1">
        <legend className="font-semibold">Ыкмасы</legend>
        <div className="grid sm:grid-cols-2 gap-x-4">
          {methods.map((m) => (
            <label key={m.v} className="flex items-center gap-3 min-h-11 text-base">
              <input type="radio" name="method" value={m.v} required checked={method === m.v} onChange={() => pick(m.v)} className="size-5" />{m.t}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-1">
        <legend className="font-semibold">Кайсы этаптардан өтөт</legend>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4">
          {([["design", "Дизайн"], ["print", "Печать"], ["cal", "Каландр"], ["sew", "Тигүү"]] as const).map(([k, t]) => (
            <label key={k} className="flex items-center gap-3 min-h-11 text-base">
              <input type="checkbox" name={k} checked={st[k]} onChange={(e) => setSt((x) => ({ ...x, [k]: e.target.checked }))} className="size-5" />{t}
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-500">Керек эмес этаптын белгисин алып салыңыз: заказ ал кызматкерге барбай, түз кийинкисине өтөт.{st.design ? " Дизайндан кийин кардар макетти бекитет." : ""}</p>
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

      {method === "DTF" && (
        <label className="block">Даяр футболка складдан (кардардын өз кийими болсо, бош калтырыңыз)
          {stock.length ? (
            <select name="stock" value={stockId} onChange={(e) => setStockId(e.target.value)} className={input}>
              <option value="">Жок, кардардын өз кийими же кездеме</option>
              {stock.map((s) => <option key={s.id} value={s.id}>{s.label} · калды {s.qty}</option>)}
            </select>
          ) : <p className="mt-1 text-sm text-slate-500">{stockErr ? `Тамганын склады ачылган жок: ${stockErr}` : "Складда футболка жок"}</p>}
          {picked && Number(n) > picked.qty && <p className="mt-1 rounded-lg bg-amber-100 text-amber-900 px-3 py-2 text-sm">⚠️ Складда {picked.qty} гана калды, сиз {n} жаздыңыз</p>}
          {picked && <input type="hidden" name="stock_label" value={picked.label} />}
        </label>
      )}

      <div className="grid sm:grid-cols-3 gap-4">
        <label>Саны<input name="n" type="number" min="1" max="1000000" step="1" required value={n} onChange={(e) => setN(e.target.value)} className={input} /></label>
        <label>Бирдиги
          <select name="unit" value={meter ? unit : "piece"} onChange={(e) => setUnit(e.target.value)} disabled={!meter} className={input}>
            <option value="piece">даана</option>
            {meter && <option value="meter">метр</option>}
          </select>
        </label>
        <label>{unit === "meter" && meter ? "1 метрдин баасы, сом" : "1 даананын баасы, сом"}
          <input name="price" type="number" min="0" step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} className={input} />
        </label>
      </div>
      <p className="text-base">Жалпы суммасы: <b>{total.toLocaleString("ru-RU")} сом</b></p>
    </>
  );
}
