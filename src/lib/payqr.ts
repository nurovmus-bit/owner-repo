import crypto from "node:crypto";
import { del, put } from "@vercel/blob";
import { getSetting, setSetting } from "./db";

/** Төлөм QR-коду (МБанк ж.б.) жана реквизиттер: бот кардар сураганда жиберет. */
export type PayQr = { path: string; mime: string; size: number };

export async function getPayQr(): Promise<PayQr | null> {
  const raw = await getSetting("pay_qr", "");
  try { const q = JSON.parse(raw) as PayQr; return q?.path ? q : null; } catch { return null; }
}
export const getPayText = () => getSetting("pay_text", "");

export async function savePayQr(file: File) {
  const mime = file.type;
  if (!/^image\/(jpeg|png)$/.test(mime)) throw new Error("JPG же PNG сүрөт гана");
  if (file.size > 4 * 1024 * 1024) throw new Error("Сүрөт 4 МБдан ашпашы керек");
  const path = `pay/qr-${crypto.randomUUID()}.${mime === "image/png" ? "png" : "jpg"}`;
  await put(path, Buffer.from(await file.arrayBuffer()), { access: "private", contentType: mime });
  const old = await getPayQr();
  await setSetting("pay_qr", JSON.stringify({ path, mime, size: file.size }));
  if (old) await del(old.path).catch(() => {});
}
export async function clearPayQr() {
  const old = await getPayQr();
  await setSetting("pay_qr", "");
  if (old) await del(old.path).catch(() => {});
}
