import type { NextRequest } from "next/server";
import { syncReady, tamgaCostHint } from "@/lib/sync";

/** «Из прошлого заказа»: Тамгадагы акыркы себестоимость (админкага кирген киши гана, proxy текшерет). */
export async function GET(req: NextRequest) {
  const method = req.nextUrl.searchParams.get("method") ?? "";
  const unit = req.nextUrl.searchParams.get("unit") === "meter" ? "meter" : "piece";
  if (!method || !(await syncReady()).tamga) return Response.json({ cost: null });
  const r = await tamgaCostHint(method, unit).catch(() => null);
  return Response.json(r ?? { cost: null }, { headers: { "cache-control": "no-store" } });
}
