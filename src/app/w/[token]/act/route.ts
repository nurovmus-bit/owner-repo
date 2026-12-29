import type { NextRequest } from "next/server";
import { addNote, finishOrder, setShareQty, sharesFor, getOrder, setPrintLink, staffByToken, takeOrder } from "@/lib/orders";
import { PAY_ROLES, recordPay } from "@/lib/sync";

export const maxDuration = 60;

/** Цехтин барагындагы кадимки формалар (JS жок телефондо да иштейт). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await staffByToken(token);
  if (!s) return new Response("Шилтеме иштебейт", { status: 404 });
  const f = await req.formData();
  const id = Number(f.get("id"));
  const a = f.get("a");
  const err = !Number.isSafeInteger(id) ? "Заказ табылган жок"
    : a === "take" ? await takeOrder(id, s)
    : a === "done" ? await finishOrder(id, s, f)
    : a === "note" ? await addNote(id, s, String(f.get("text") ?? ""))
    : a === "link" ? (s.role === "design" && (await getOrder(id))?.route.includes("design")
        ? await setPrintLink(id, String(f.get("text") ?? ""), s.name) : "Шилтемени дизайнер гана коёт")
    : a === "pay" ? (PAY_ROLES.includes(s.role) && (await mayPay(id, s.id, s.role))
        ? (await recordPay(id, s.id, Number(f.get("qty")), String(f.get("rate") ?? "").trim() ? Number(f.get("rate")) : null)) ?? (await setShareQty(id, s.id, Number(f.get("qty"))), null)
        : "Бул заказдын акысын футболкага жабыштырган адам гана жазат")
    : "Белгисиз аракет";
  return new Response(null, { status: 303, headers: { Location: `/w/${token}${err ? `?msg=${encodeURIComponent(err)}` : ""}` } });
}

/** DTF акысын футболкага жабыштырган адам гана жазат (печатник тандайт). Эски заказдарда — печатник. */
async function mayPay(id: number, staffId: number, role: string) {
  const o = (await getOrder(id)) as { presser_id?: number | null } | undefined;
  if (!o) return false;
  if ((await sharesFor(id)).some((x) => x.staff_id === staffId)) return true;
  return o.presser_id == null && role === "print";
}
