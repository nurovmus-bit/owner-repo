import { staffByToken } from "@/lib/orders";
import { ROLES } from "@/lib/stages";

/** Кызматкердин өз барагы колдонмо катары: ачканда түз «Менин иштерим» чыгат. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await staffByToken(token);
  if (!s) return new Response("Not found", { status: 404 });
  const base = `/w/${token}`;
  return Response.json({
    name: `Panurtex · ${s.name}`,
    short_name: s.name.slice(0, 12),
    description: `${ROLES[s.role] ?? ""}: менин иштерим`,
    id: base,
    start_url: base,
    scope: `${base}/`,
    display: "standalone",
    background_color: "#f1f5f9",
    theme_color: "#1d4ed8",
    lang: "ky",
    icons: [
      { src: "/pwa/work-192.png", sizes: "192x192", type: "image/png" },
      { src: "/pwa/work-512.png", sizes: "512x512", type: "image/png" },
      { src: "/pwa/work-mask-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, { headers: { "content-type": "application/manifest+json", "cache-control": "private, no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" } });
}
