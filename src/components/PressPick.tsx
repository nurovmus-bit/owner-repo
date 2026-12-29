"use client";

import { useState } from "react";

/** Печатник: DTFти ким жабыштырат (бир нече адам болушу мүмкүн, ар ким өз санын өзү жазат), же пленка бойдон кетет. */
export default function PressPick({ people, filmOnly }: { people: { id: number; name: string }[]; filmOnly: boolean }) {
  const [film, setFilm] = useState(filmOnly);
  return (
    <fieldset className="space-y-1">
      <legend className="font-semibold">Футболкага ким жабыштырат?</legend>
      <label className="flex items-center gap-3 min-h-11 text-base">
        <input type="checkbox" name="film_only" value="1" checked={film} onChange={(e) => setFilm(e.target.checked)} className="size-5" />
        Жабыштырылбайт — кардар пленка бойдон алат
      </label>
      {!film && (
        <>
          {people.map((p, i) => (
            <label key={p.id} className="flex items-center gap-3 min-h-11 text-base">
              <input type="checkbox" name={`pr_${p.id}`} value="1" defaultChecked={i === 0} className="size-5" />{p.name}
            </label>
          ))}
          <p className="text-xs text-slate-500">Белгиленгендердин ар бири өз барагынан канча даана жабыштырганын жазат. Баары жазганда заказ менеджерге өтөт (каландрга барбайт).</p>
        </>
      )}
    </fieldset>
  );
}
