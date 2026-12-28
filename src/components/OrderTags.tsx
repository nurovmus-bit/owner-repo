import { cache } from "react";
import { getSetting } from "@/lib/db";
import type { Order } from "@/lib/orders";
import { daysTo, dueText, som } from "@/lib/stages";

const tag = "text-xs font-semibold rounded-md px-2 py-1 ";
export function DueTag({ o }: { o: Order }) {
  if (o.stage === "done") return <span className={tag + "bg-slate-100"}>Берилди</span>;
  return <span className={tag + (daysTo(o.due) < 0 ? "bg-red-100 text-red-800" : "bg-slate-100")}>{dueText(o.due)}</span>;
}
export function PayTag({ o }: { o: Order }) {
  const left = o.total - o.paid;
  if (!left) return <span className={tag + "bg-green-100 text-green-800"}>Төлөндү</span>;
  if (o.stage === "done") return <span className={tag + "bg-violet-100 text-violet-800"}>Карыз {som(left)}</span>;
  return o.paid
    ? <span className={tag + "bg-amber-100 text-amber-900"}>Калганы {som(left)}</span>
    : <span className={tag + "bg-red-100 text-red-800"}>Төлөнгөн жок</span>;
}

/** Заказ даяр болушу керек болгон саат (Бишкек), Жөндөөлөрдөн; бир суроого бир жолу окулат. */
const dueHour = cache(async () => {
  const h = Number(await getSetting("due_hour", "18").catch(() => "18"));
  return Number.isInteger(h) && h >= 0 && h <= 23 ? h : 18;
});
const left = (min: number) => {
  const m = Math.abs(Math.round(min));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d ? `${d} күн ${h} саат` : h ? `${h} саат${mm ? ` ${mm} мүн` : ""}` : `${mm} мүн`;
};

/** Мөөнөт тилкеси: заказ ачылгандан даяр боло турган күндүн саатына чейин калган убакыт азайып, өңү өзгөрөт. */
export async function DueBar({ o }: { o: Order & { created_at?: Date } }) {
  if (o.stage === "ready" || o.stage === "done" || !o.created_at) return null;
  const end = Date.parse(`${o.due}T${String(await dueHour()).padStart(2, "0")}:00:00+06:00`);
  const start = new Date(o.created_at).getTime();
  // eslint-disable-next-line react-hooks/purity -- сервер ар бир жаңылоодо азыркы убакытты алат
  const now = Date.now();
  const total = Math.max(end - start, 60_000);
  const rest = (end - now) / total;
  const mins = (end - now) / 60_000;
  const [bar, text, label] = rest <= 0 ? ["bg-red-600", "text-red-700", `🔴 Мөөнөт өттү · ${left(mins)} кечикти`]
    : rest < 0.25 ? ["bg-orange-500", "text-orange-700", `🟠 Аз калды · ${left(mins)}`]
    : rest <= 0.5 ? ["bg-yellow-500", "text-yellow-700", `🟡 Убакыттын жарымы кетти · ${left(mins)} калды`]
    : ["bg-green-600", "text-green-700", `🟢 ${left(mins)} калды`];
  const w = rest <= 0 ? 100 : Math.max(3, Math.min(100, Math.round(rest * 100)));
  return (
    <span className="block">
      <span className="block h-2 rounded-full bg-slate-200 overflow-hidden"><span className={`block h-full rounded-full ${bar}`} style={{ width: `${w}%` }} /></span>
      <span className={`block mt-1 text-xs font-semibold ${text}`}>{label}</span>
    </span>
  );
}
