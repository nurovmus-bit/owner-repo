export const STATUS: Record<string, { label: string; cls: string }> = {
  new: { label: "Жаңы", cls: "bg-sky-100 text-sky-800" },
  in_progress: { label: "Сүйлөшүүдө", cls: "bg-amber-100 text-amber-800" },
  handoff: { label: "Менеджер керек", cls: "bg-rose-100 text-rose-800" },
  won: { label: "Сатылды", cls: "bg-emerald-100 text-emerald-800" },
  lost: { label: "Сатылган жок", cls: "bg-slate-200 text-slate-700" },
  personal: { label: "Жеке (кардар эмес)", cls: "bg-violet-100 text-violet-800" },
};

export function fmtTime(d: Date) {
  return new Date(d).toLocaleString("ru-RU", {
    timeZone: "Asia/Bishkek", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit",
  });
}
