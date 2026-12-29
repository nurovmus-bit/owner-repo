import type { NextRequest } from "next/server";
import { addNote, addUsage, finishOrder, getOrder, setPrintLink, staffByToken, takeOrder } from "@/lib/orders";
import { PAY_ROLES, recordPay } from "@/lib/sync";

import type { Stage } from "@/lib/stages";

export const maxDuration = 60;
const USE = ["print", "cal"];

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
    : a === "done" ? (await finishOrder(id, s)) ?? (USE.includes(s.role) ? await addUsage(id, s.name, s.id, f) : null)
    : a === "use" ? (USE.includes(s.role) && (await getOrder(id))?.route.includes(s.role as Stage) ? await addUsage(id, s.name, s.id, f) : "Материалды печатник же каландрчы жазат")
    : a === "note" ? await addNote(id, s, String(f.get("text") ?? ""))
    : a === "link" ? (s.role === "design" && (await getOrder(id))?.route.includes("design")
        ? await setPrintLink(id, String(f.get("text") ?? ""), s.name) : "Шилтемени дизайнер гана коёт")
    : a === "pay" ? (PAY_ROLES.includes(s.role)
        ? await recordPay(id, s.id, Number(f.get("qty")), String(f.get("rate") ?? "").trim() ? Number(f.get("rate")) : null)
        : "Акыны печатник же каландрчы гана жазат")
    : "Белгисиз аракет";
  return new Response(null, { status: 303, headers: { Location: `/w/${token}${err ? `?msg=${encodeURIComponent(err)}` : ""}` } });
}
