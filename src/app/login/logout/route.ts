import type { NextRequest } from "next/server";
import { COOKIE } from "@/lib/auth";

/** Ушул телефондон чыгуу. */
export function POST(req: NextRequest) {
  return new Response(null, { status: 303, headers: {
    Location: new URL("/login?e=out", req.url).toString(),
    "Set-Cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
  } });
}
