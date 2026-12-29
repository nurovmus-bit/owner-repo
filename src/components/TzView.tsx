import { tzFilled, tzKindLabel, tzPlaces, tzRows, type Tz } from "@/lib/tz";

/** ТЗни көрсөтүү: печатник, дизайнер, каландрчы жана тигүүчү үчүн ири, түшүнүктүү. */
export default function TzView({ tz, link, extra }: { tz?: Tz | null; link?: string | null; extra?: string }) {
  if (!tzFilled(tz) && !link) return null;
  const t = tz ?? {};
  const places = tzPlaces(t);
  const url = link && /^https?:\/\//i.test(link);
  return (
    <div className="rounded-xl bg-amber-50 border-2 border-amber-300 p-3 space-y-2 text-base">
      <div className="font-bold">📋 ЭМНЕ КЫЛУУ КЕРЕК{t.kind ? <span className="font-normal text-slate-600"> · {tzKindLabel(t.kind)}</span> : null}</div>
      {extra && <p className="text-sm text-slate-700">{extra}</p>}
      {t.what && <p><b>Эмне:</b> {t.what}</p>}
      {places.length > 0 && (
        <div className="grid grid-cols-3 gap-1 text-center">
          {places.map(([p, s]) => (
            <div key={p} className="bg-white rounded-lg border p-2"><div className="text-sm font-bold">{p}</div><div className="font-mono text-lg">{s || "—"}</div></div>
          ))}
        </div>
      )}
      {tzRows(t).map(([k, v]) => <p key={k} className="whitespace-pre-line"><b>{k}:</b> {v}</p>)}
      {t.note && <p className="whitespace-pre-line">💬 {t.note}</p>}
      {link && (url
        ? <a href={link} target="_blank" rel="noreferrer" className="block text-center bg-blue-600 text-white rounded-lg py-2 font-semibold">🔗 Макетти ачуу</a>
        : <p><b>🔗 Папка:</b> <code className="break-all select-all">{link}</code></p>)}
    </div>
  );
}
