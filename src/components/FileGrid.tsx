import type { FileRow } from "@/lib/files";

const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1024))} КБ`);
export const isPicture = (f: FileRow) => /^image\/(jpeg|png|webp|gif)$/.test(f.mime) && f.size <= 8 * 1048576;

/** Кичирейтилген сүрөт же файлдын аты. */
export function FileThumb({ f, base }: { f: FileRow; base: string }) {
  return isPicture(f) ? (
    // eslint-disable-next-line @next/next/no-img-element -- жабык файл, сүрөт оптимизатору сырсөздөн өтө албайт
    <img src={`${base}/${f.id}`} alt={f.name || "Сүрөт"} loading="lazy" className="w-full h-28 object-contain bg-slate-100" />
  ) : (
    <span className="h-28 flex flex-col justify-center items-center gap-1 px-2 bg-slate-100 text-center text-xs">
      <b className="uppercase text-base">{/\.(\w+)$/.exec(f.path)?.[1] ?? "файл"}</b>
      <span className="line-clamp-2 break-all">{f.name}</span>
      <span className="text-slate-500">{size(f.size)}</span>
    </span>
  );
}

export default function FileGrid({ files, base, action }: {
  files: FileRow[]; base: string; action?: (f: FileRow) => React.ReactNode;
}) {
  if (!files.length) return null;
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2">
      {files.map((f) => (
        <li key={f.id} className="rounded-lg border overflow-hidden bg-white">
          <a href={`${base}/${f.id}`} target="_blank" className="block"><FileThumb f={f} base={base} /></a>
          <div className="flex justify-between items-center text-xs">
            <a href={`${base}/${f.id}?dl=1`} className="min-h-9 px-2 flex items-center text-emerald-700 font-semibold">Жүктөп алуу</a>
            {action?.(f)}
          </div>
        </li>
      ))}
    </ul>
  );
}
