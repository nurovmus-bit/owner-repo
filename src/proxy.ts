import { NextResponse, type NextRequest } from "next/server";

/** Админ панелин жөнөкөй сырсөз менен коргоо (ADMIN_PASSWORD). WhatsApp webhook ачык калат. */
export function proxy(req: NextRequest) {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return NextResponse.next(); // локалдык иштеп чыгууда сырсөз жок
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
  matcher: ["/((?!api/whatsapp/webhook|_next/static|_next/image|favicon.ico).*)"],
};
