import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { filesFor, orderFiles, serveFile, staffSees } from "@/lib/files";
import { getOrder, staffByToken } from "@/lib/orders";

export const maxDuration = 300;

/** Кызматкер өз барагында көрүнгөн файлдарды гана ача алат. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id: raw } = await params;
  const s = await staffByToken(token);
  const id = Number(raw);
  if (s && Number.isSafeInteger(id)) {
    for (const { order_id } of await sql<{ order_id: number }[]>`SELECT order_id FROM order_files WHERE file_id = ${id}`) {
      const o = await getOrder(order_id);
      const f = o && staffSees(o, s) && filesFor(s.role, o, await orderFiles(o.id)).find((x) => x.id === id);
      if (f) return serveFile(f, req.nextUrl.searchParams.has("dl"));
    }
  }
  return new Response("Файл табылган жок", { status: 404 });
}
