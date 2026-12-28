import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, checkPassword, checkToken } from "@/lib/auth";

/** Админ панелин сыр сөз менен коргоо (ADMIN_PASSWORD). Бир жолу киргенде телефон 90 күн эстеп калат. */
export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  // Цехтин жеке шилтемелери: токен барактын өзүндө текшерилет. Баракка POST жабык —
  // болбосо ал жерден админдин Server Action'дорун сырсөзсүз чакырса болот.
  if (path.startsWith("/w/")) {
    if (req.method === "GET" || req.method === "HEAD") return NextResponse.next();
    if (req.method === "POST" && /^\/w\/[\w-]+\/(act|files)$/.test(path) && !req.headers.has("next-action")) return NextResponse.next();
    return new NextResponse("Method not allowed", { status: 405 });
  }
  // Кирүү барагы ачык, бирок Server Action ал аркылуу чакырылбайт
  if (path === "/login" || path === "/login/submit" || path === "/login/logout") {
    if (req.headers.has("next-action")) return new NextResponse("Method not allowed", { status: 405 });
    return NextResponse.next();
  }
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    // Локалдык иштеп чыгууда сырсөз жок болсо болот; Vercel'де болсо панель жабык турат
    if (!process.env.VERCEL) return NextResponse.next();
    return new NextResponse("ADMIN_PASSWORD коюлган эмес: Vercel → Settings → Environment Variables", { status: 503 });
  }
  if (await checkToken(password, req.cookies.get(COOKIE)?.value)) return NextResponse.next();
  // Мурунку жол (браузердин сыр сөз терезеси) да иштей берет
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Basic ")) {
    const [, pass = ""] = atob(auth.slice(6)).split(":");
    if (await checkPassword(password, pass)) return NextResponse.next();
  }
  if ((req.method === "GET" || req.method === "HEAD") && !path.startsWith("/api/")) {
    const url = new URL("/login", req.url);
    if (path !== "/") url.searchParams.set("next", path + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return new NextResponse("Кирүү үчүн сырсөз керек", { status: 401 });
}

export const config = {
  matcher: ["/((?!api/whatsapp/webhook|api/health|privacy|terms|data-deletion|_next/static|_next/image|favicon.ico|app\\.webmanifest|pwa/).*)"],
};
