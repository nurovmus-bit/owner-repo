"use client";

import { useEffect, useRef, useState } from "react";

type C = { id: string; name: string; phone: string };

/** Кардар: Тамгадагы тизмеден тандоо, же жаңы кардардын аты жана номери (Тамгада өзү ачылат). */
export default function ClientPicker({ name, phone, picked, tamga }: { name: string; phone: string; picked: C | null; tamga: boolean }) {
  const [client, setClient] = useState(picked?.name ?? name);
  const [tel, setTel] = useState(phone || picked?.phone || "");
  const [sel, setSel] = useState<C | null>(picked);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<C[]>([]);
  const [err, setErr] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (q.trim().length < 2) return;
    timer.current = setTimeout(async () => {
      const r = await fetch(`/api/tamga-clients?q=${encodeURIComponent(q.trim())}`).then((x) => x.json()).catch(() => ({ clients: [], error: "Тармак катасы" }));
      setFound(r.clients ?? []);
      setErr(r.error ?? "");
    }, 300);
  }, [q]);

  const input = "mt-1 w-full min-h-11 rounded-lg border bg-white px-3 text-base";
  return (
    <div className="sm:col-span-2 space-y-2">
      <input type="hidden" name="tclient" value={sel?.id ?? ""} />
      {tamga && (
        <div className="relative">
          {sel ? (
            <p className="rounded-lg bg-emerald-50 text-emerald-900 px-3 py-2 flex justify-between items-center gap-2">
              <span>✅ Тамгадагы кардар: <b>{sel.name}</b>{sel.phone ? ` · ${sel.phone}` : ""}</span>
              <button type="button" onClick={() => setSel(null)} className="min-h-9 px-2 text-slate-600">Алмаштыруу</button>
            </p>
          ) : (
            <label className="block">Тамгадан кардар издөө (аты же номери)
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Мисалы, Айбек же 0555" className={input} autoComplete="off" />
              {q.trim().length >= 2 && (
                <ul className="absolute z-10 left-0 right-0 mt-1 bg-white border rounded-lg shadow max-h-64 overflow-y-auto">
                  {found.map((c) => (
                    <li key={c.id}>
                      <button type="button" className="w-full text-left px-3 py-2 min-h-11 hover:bg-slate-100"
                        onClick={() => { setSel(c); setClient(c.name); if (c.phone && !tel) setTel(c.phone); setQ(""); setFound([]); }}>
                        {c.name}{c.phone ? <span className="text-slate-500"> · {c.phone}</span> : null}
                      </button>
                    </li>
                  ))}
                  {!found.length && <li className="px-3 py-2 text-slate-500">{err || "Табылган жок: жаңы кардар катары ачылат"}</li>}
                </ul>
              )}
            </label>
          )}
          {!sel && <p className="text-xs text-slate-500 mt-1">Тамгада жок болсо, төмөнкү аты жана номери менен жаңы кардар ачылат.</p>}
        </div>
      )}
      <div className="grid sm:grid-cols-2 gap-4">
        <label>Кардар<input name="client" required value={client} onChange={(e) => setClient(e.target.value)} readOnly={!!sel} className={input} /></label>
        <label>WhatsApp номери<input name="phone" type="tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="0700 …" className={input} /></label>
      </div>
    </div>
  );
}
