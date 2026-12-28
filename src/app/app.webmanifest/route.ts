/** Админканы телефондун башкы экранына колдонмо катары коюу үчүн. Сырсөзсүз ачылат (браузер аны cookie'сиз сурайт). */
export function GET() {
  return Response.json({
    name: "Panurtex",
    short_name: "Panurtex",
    description: "WhatsApp кардарлары жана заказдар",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f1f5f9",
    theme_color: "#047857",
    lang: "ky",
    icons: [
      { src: "/pwa/admin-192.png", sizes: "192x192", type: "image/png" },
      { src: "/pwa/admin-512.png", sizes: "512x512", type: "image/png" },
      { src: "/pwa/admin-mask-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Диалогдор", url: "/" },
      { name: "Заказдар", url: "/orders" },
    ],
  }, { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } });
}
