import crypto from "node:crypto";
import { get, head, issueSignedToken, presignUrl, put } from "@vercel/blob";
import { sql } from "./db";
import type { Stage } from "./stages";
import { downloadMedia } from "./whatsapp";

export type FileKind = "ref" | "design" | "print" | "work";
export type FileRow = { id: number; message_id: number | null; path: string; name: string; mime: string; size: number; created_at: Date };
export type OrderFile = FileRow & { kind: FileKind; ver: number; added_by: string };
type OrderLike = { id: number; ver: number; stage: Stage; route: Stage[]; taken_by: number | null };
type StaffLike = { id: number; role: string };

export const MAX_UPLOAD = 200 * 1024 * 1024;
const HOUR = 3600_000;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
/** Аты менен даректе жеке маалымат калбасын: сактоодо кокус ат, чыныгы аты базада. */
function newPath(folder: string, name: string, mime = "") {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1].toLowerCase() ?? EXT[mime];
  return `${folder}/${crypto.randomUUID()}${ext ? `.${ext}` : ""}`;
}

/** WhatsApp'тан келген сүрөттү же файлды сактайт. */
export async function storeInbound(m: { contactId: number; messageId: number; mediaId: string; name?: string }): Promise<number> {
  const { data, mime: full } = await downloadMedia(m.mediaId);
  const mime = full.split(";")[0].trim();
  const path = newPath(`chat/${m.contactId}`, m.name ?? "", mime);
  await put(path, Buffer.from(data), { access: "private", contentType: mime });
  const [f] = await sql<{ id: number }[]>`INSERT INTO files (contact_id, message_id, path, name, mime, size)
    VALUES (${m.contactId}, ${m.messageId}, ${path}, ${m.name ?? ""}, ${mime}, ${data.byteLength}) RETURNING id`;
  return f.id;
}

export const contactFiles = (contactId: number, limit = 40) =>
  sql<(FileRow & { used: boolean })[]>`
    SELECT f.*, EXISTS (SELECT 1 FROM order_files x WHERE x.file_id = f.id) AS used
    FROM files f WHERE f.contact_id = ${contactId} ORDER BY f.id DESC LIMIT ${limit}`;

export const orderFiles = (orderId: number) => sql<OrderFile[]>`
  SELECT f.*, x.kind, x.ver, x.added_by FROM order_files x JOIN files f ON f.id = x.file_id
  WHERE x.order_id = ${orderId} ORDER BY x.ver DESC, f.id`;

/** Файлды заказга тиркейт. Кардарга жөнөтүлүп калган вариантка жаңы макет кошулбайт — кийинки вариант ачылат. */
export async function attachFile(orderId: number, fileId: number, kind: FileKind, by: string): Promise<number> {
  if (kind === "design") await sql`UPDATE orders SET ver = ver + 1, fix_at = NULL WHERE id = ${orderId} AND sent_ver = ver`;
  const versioned = kind === "design" || kind === "print";
  const [r] = await sql<{ ver: number }[]>`
    INSERT INTO order_files (order_id, file_id, kind, ver, added_by)
    SELECT id, ${fileId}, ${kind}, CASE WHEN ${versioned} THEN ver ELSE 0 END, ${by} FROM orders WHERE id = ${orderId}
    ON CONFLICT (order_id, file_id) DO UPDATE SET kind = EXCLUDED.kind, ver = EXCLUDED.ver RETURNING ver`;
  return r?.ver ?? 0;
}

export const designsOf = (files: OrderFile[], ver: number) => files.filter((f) => f.kind === "design" && f.ver === ver);

/** Кызматкер эмнени көрөт: дизайнер — баарын; калгандар — азыркы макетти, ал жок болсо кардардын сүрөттөрүн. */
export function filesFor(role: string, o: { ver: number }, files: OrderFile[]): OrderFile[] {
  if (role === "design") return files.filter((f) => f.kind !== "work");
  const now = files.filter((f) => (f.kind === "design" || f.kind === "print") && f.ver === o.ver);
  return now.length ? now : files.filter((f) => f.kind === "ref");
}
/** Дизайнер макетин өткөргөндөн кийин да көрөт: печать файлын кошуу үчүн. */
export const isPassed = (o: OrderLike, s: StaffLike) =>
  s.role === "design" && o.route.includes("design") && (o.stage === "approve" || o.stage === "print");
export const staffSees = (o: OrderLike, s: StaffLike) => o.stage === s.role || isPassed(o, s);
/** Дизайнер макетти гана жүктөйт. Печать файлы жүктөлбөйт: анын шилтемеси (папкасы) жазылат. */
export const staffMayAdd = (o: OrderLike, s: StaffLike, kind: FileKind) =>
  s.role === "design" && o.stage === "design" && o.taken_by === s.id && kind === "design";

// ---------- Браузерден түз сактагычка жүктөө (чоң файл функция аркылуу өтпөйт) ----------
export async function startUpload(orderId: number, name: string, size: number) {
  if (!(size > 0) || size > MAX_UPLOAD) throw new Error("Файл бош же 200 МБдан чоң");
  const pathname = newPath(`orders/${orderId}`, name);
  const limits = { pathname, maximumSizeInBytes: MAX_UPLOAD, validUntil: Date.now() + HOUR };
  const token = await issueSignedToken({ ...limits, operations: ["put"] });
  const { presignedUrl } = await presignUrl(token, { ...limits, operation: "put", access: "private", addRandomSuffix: false });
  return { url: presignedUrl, path: pathname };
}

export async function finishUpload(orderId: number, path: string, name: string): Promise<{ id: number; fresh: boolean }> {
  if (!new RegExp(`^orders/${orderId}/[0-9a-f-]{36}(\\.[a-z0-9]{1,5})?$`).test(path)) throw new Error("Файл табылган жок");
  const b = await head(path);
  const rows = await sql<{ id: number }[]>`INSERT INTO files (path, name, mime, size)
    VALUES (${path}, ${name.slice(0, 200)}, ${b.contentType}, ${b.size}) ON CONFLICT (path) DO NOTHING RETURNING id`;
  if (rows.length) return { id: rows[0].id, fresh: true };
  const [f] = await sql<{ id: number }[]>`SELECT id FROM files WHERE path = ${path}`;
  return { id: f.id, fresh: false };
}

/** Meta файлды өзү алып кетиши үчүн бир сааттык шилтеме. */
export async function tempUrl(pathname: string): Promise<string> {
  const validUntil = Date.now() + HOUR;
  const token = await issueSignedToken({ pathname, operations: ["get"], validUntil });
  return (await presignUrl(token, { operation: "get", pathname, validUntil, access: "private" })).presignedUrl;
}

const INLINE = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]);
/** Файлды браузерге берет. Укукту чакырган жак текшерет. */
export async function serveFile(f: FileRow, download: boolean): Promise<Response> {
  const r = await get(f.path, { access: "private" });
  if (r?.statusCode !== 200) return new Response("Файл табылган жок", { status: 404 });
  const inline = INLINE.has(f.mime) && !download;
  const ext = /\.\w+$/.exec(f.path)?.[0] ?? "";
  return new Response(r.stream, {
    headers: {
      // Сүрөттөн башкасы (мисалы SVG, HTML) биздин дарегибизде ачылбайт, жүктөлөт гана
      "Content-Type": inline ? f.mime : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name || `panurtex-${f.id}${ext}`)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
