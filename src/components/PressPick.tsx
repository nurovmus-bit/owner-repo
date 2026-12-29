"use client";

import { useState } from "react";

/** Печатник: DTFти ким канча жабыштырды (бир нече адам болушу мүмкүн), же пленка бойдон кетет. */
export default function PressPick({ people, n, filmOnly }: { people: { id: number; name: string }[]; n: number; filmOnly: boolean }) {
  const [film, setFilm] = useState(filmOnly);
  const [on, setOn] = useState<Record<number, boolean>>({ [people[0].id]: true });
  const [qty, setQty] = useState<Record<number, string>>({ [people[0].id]: n ? String(n) : "" });
  const total = people.reduce((a, p) => a + (on[p.id] ? Number(qty[p.id]) || 0 : 0), 0);
  return (
    <fieldset className="space-y-1">
      <legend className="font-semibold">Футболкага ким жабыштырды?</legend>
      <label className="flex items-center gap-3 min-h-11 text-base">
        <input type="checkbox" name="film_only" value="1" checked={film} onChange={(e) => setFilm(e.target.checked)} className="size-5" />
        Жабыштырылбайт — кардар пленка бойдон алат
      </label>
      {!film && (
        <>
          {people.map((p) => (
            <div key={p.id} className="flex items-center gap-2">
              <label className="flex items-center gap-3 min-h-11 text-base flex-1">
                <input type="checkbox" name={`pr_${p.id}`} value="1" checked={Boolean(on[p.id])} onChange={(e) => setOn((x) => ({ ...x, [p.id]: e.target.checked }))} className="size-5" />{p.name}
              </label>
              {on[p.id] && <input name={`prq_${p.id}`} type="number" min="1" step="1" required inputMode="numeric" value={qty[p.id] ?? ""}
                onChange={(e) => setQty((x) => ({ ...x, [p.id]: e.target.value }))} placeholder="даана" className="w-24 min-h-11 rounded-lg border px-2 text-base" />}
            </div>
          ))}
          {n > 0 && (
            <p className={`text-sm font-semibold ${total === n ? "text-emerald-700" : total > n ? "text-red-700" : "text-amber-700"}`}>
              Бардыгы: {total} / {n} {total === n ? "✅" : total > n ? "— заказдан көп" : "— калганын кийин менеджер кошот"}
            </p>
          )}
          <p className="text-xs text-slate-500">Ар бири «Менин акым» бөлүмүнөн өз санын жазат. DTF каландрга барбайт, түз тапшырууга өтөт.</p>
        </>
      )}
    </fieldset>
  );
}
