import type { NextRequest } from "next/server";
import { syncReady, tamgaClients } from "@/lib/sync";

/** Заказ формасы үчүн Тамганын кардарларын издөө (админкага кирген киши гана, proxy текшерет). */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2 || !(await syncReady()).tamga) return Response.json({ clients: [] });
  try {
    return Response.json({ clients: await tamgaClients(q) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ clients: [], error: e instanceof Error ? e.message.slice(0, 150) : "Ката" });
  }
}
