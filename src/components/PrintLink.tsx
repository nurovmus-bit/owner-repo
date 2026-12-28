/** Печать файлынын шилтемеси: интернет шилтемеси болсо басылат, папканын жолу болсо текст катары көрүнөт (көчүрүп алса болот). */
export default function PrintLink({ link }: { link?: string | null }) {
  if (!link) return null;
  const url = /^https?:\/\//i.test(link);
  return (
    <div className="rounded-lg bg-sky-50 border border-sky-200 px-3 py-2 text-sm">
      <div className="font-semibold text-sky-900">🖨 Печать файлы</div>
      {url ? (
        <a href={link} target="_blank" rel="noreferrer" className="break-all text-sky-700 underline">{link}</a>
      ) : (
        <code className="block break-all select-all text-slate-800">{link}</code>
      )}
    </div>
  );
}
