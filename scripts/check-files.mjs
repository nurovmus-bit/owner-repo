// Vercel'де чогултканда файл сактагычты текшерет: браузердегидей жүктөө, Meta'дагыдай шилтеме менен окуу, өчүрүү.
// Ката болсо чогултууну токтотпойт, логго гана жазат.
import { del, get, head, issueSignedToken, presignUrl } from "@vercel/blob";
import crypto from "node:crypto";

if (process.env.VERCEL) {
  const pathname = `health/${crypto.randomUUID()}.png`;
  try {
    const lim = { pathname, maximumSizeInBytes: 1000, validUntil: Date.now() + 600_000 };
    const token = await issueSignedToken({ ...lim, operations: ["put", "get"] });
    const up = await presignUrl(token, { ...lim, operation: "put", access: "private", addRandomSuffix: false });
    const origin = "https://panurtex-whatsapp-bot.vercel.app";
    const pre = await fetch(up.presignedUrl, { method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" } });
    const put = await fetch(up.presignedUrl, { method: "PUT", body: "test", headers: { Origin: origin, "Content-Type": "image/png" } });
    const info = await head(pathname);
    const link = await presignUrl(token, { operation: "get", pathname, validUntil: lim.validUntil, access: "private" });
    const viaLink = await fetch(link.presignedUrl);
    const bare = await fetch(info.url);
    const own = await get(pathname, { access: "private" });
    await del(pathname);
    console.log("Файл сактагыч:", JSON.stringify({
      cors: `${pre.status} ${pre.headers.get("access-control-allow-origin")} ${pre.headers.get("access-control-allow-methods")}`, put: put.status, type: info.contentType, size: info.size,
      link: viaLink.status, linkType: viaLink.headers.get("content-type"), withoutLink: bare.status, own: own?.statusCode,
    }));
  } catch (e) {
    console.error("⚠ Файл сактагыч иштебей жатат:", e instanceof Error ? e.message : e);
  }
}
