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
