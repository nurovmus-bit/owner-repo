import { NextResponse, type NextRequest } from "next/server";

/** Админ панелин жөнөкөй сырсөз менен коргоо (ADMIN_PASSWORD). WhatsApp webhook жана юридикалык барактар ачык калат. */
export function proxy(req: NextRequest) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    // Локалдык иштеп чыгууда сырсөз жок болсо болот; Vercel'де болсо панель жабык турат
    if (!process.env.VERCEL) return NextResponse.next();
    return new NextResponse("ADMIN_PASSWORD коюлган эмес: Vercel → Settings → Environment Variables", { status: 503 });
  }
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Basic ")) {
    const [, pass] = atob(auth.slice(6)).split(":");
    if (pass === password) return NextResponse.next();
  }
  return new NextResponse("Кирүү үчүн сырсөз керек", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Panurtex Admin"' },
  });
}

export const config = {
  matcher: ["/((?!api/whatsapp/webhook|api/health|privacy|terms|data-deletion|_next/static|_next/image|favicon.ico).*)"],
};
