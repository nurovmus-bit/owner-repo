import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { setSetting } from "@/lib/db";
import { serveFile } from "@/lib/files";
import { clearPayQr, getPayQr, savePayQr } from "@/lib/payqr";

const back = (req: NextRequest, msg = "") =>
  new Response(null, { status: 303, headers: { Location: new URL(`/settings${msg ? `?qr=${encodeURIComponent(msg)}` : ""}#payqr`, req.url).toString() } });

/** Админкада QR-коддун сүрөтүн көрсөтөт (proxy кирүүнү текшерет). */
export async function GET() {
  const q = await getPayQr();
  if (!q) return new Response("QR жок", { status: 404 });
  return serveFile({ id: 0, message_id: null, path: q.path, name: "qr", mime: q.mime, size: q.size, created_at: new Date() }, false);
}

/** QR-кодду жана реквизиттерди сактайт. */
export async function POST(req: NextRequest) {
  const f = await req.formData();
  await setSetting("pay_text", String(f.get("pay_text") ?? "").trim().slice(0, 500));
  try {
    if (f.get("clear")) await clearPayQr();
    else {
      const file = f.get("qr");
      if (file instanceof File && file.size > 0) await savePayQr(file);
    }
  } catch (e) {
    return back(req, e instanceof Error ? e.message : "Сакталган жок");
  }
  revalidatePath("/settings");
  return back(req, "ok");
}
