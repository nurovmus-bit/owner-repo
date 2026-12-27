import { staffMayAdd } from "@/lib/files";
import { staffByToken } from "@/lib/orders";
import { handleUpload } from "@/lib/upload-route";

/** Дизайнердин файл жүктөөсү: жеке шилтемеси менен, өз ишине гана. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const s = await staffByToken((await params).token);
  if (!s) return new Response("Шилтеме иштебейт", { status: 404 });
  return handleUpload(req, s.name, (o, kind) => staffMayAdd(o, s, kind));
}
