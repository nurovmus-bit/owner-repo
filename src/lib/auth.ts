/** Админканын кирүү белгиси (cookie). Сыр сөздөн HMAC менен кол коюлат: сыр сөз алмашса, бардык белгилер жараксыз болот. */
export const COOKIE = "pt_admin";
export const MAX_AGE = 90 * 24 * 3600;

const enc = new TextEncoder();
const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(`panurtex-admin-v1:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function makeToken(secret: string) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  return `${exp}.${await hmac(secret, `admin:${exp}`)}`;
}
export async function checkToken(secret: string, token: string | undefined) {
  const [exp, sig] = (token ?? "").split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return false;
  return same(sig, await hmac(secret, `admin:${exp}`));
}
/** Сыр сөздү убакытка көз карандысыз салыштыруу. */
export async function checkPassword(secret: string, given: string) {
  return same(await hmac(secret, `pw:${given}`), await hmac(secret, `pw:${secret}`));
}
