import { finishUpload, startUpload, type FileKind } from "./files";
import { addOrderFile, getOrder, type Order } from "./orders";

const KINDS: FileKind[] = ["ref", "design", "print"];

/** Эки кадам: start — сактагычка түз жүктөө шилтемеси, finish — жүктөлгөнүн текшерип, заказга тиркөө. */
export async function handleUpload(req: Request, by: string, allowed: (o: Order, kind: FileKind) => boolean): Promise<Response> {
  if (!req.headers.get("content-type")?.startsWith("application/json")) return new Response(null, { status: 415 });
  const b = await req.json().catch(() => ({}));
  const o = await getOrder(Number(b.order));
  const name = String(b.name ?? "").slice(0, 200);
  if (!o || !KINDS.includes(b.kind) || !allowed(o, b.kind))
    return Response.json({ error: "Бул заказга азыр файл кошууга болбойт, баракты жаңыртыңыз" }, { status: 403 });
  try {
    if (b.step === "start") return Response.json(await startUpload(o.id, name, Number(b.size)));
    const f = await finishUpload(o.id, String(b.path ?? ""), name);
    if (f.fresh) await addOrderFile(o.id, f.id, b.kind, by);
    return Response.json({ ok: true });
  } catch (e) {
    console.error(`[files] №${o.id}:`, e);
    return Response.json({ error: "Файл жүктөлгөн жок (200 МБдан чоң болбосун)" }, { status: 400 });
  }
}
