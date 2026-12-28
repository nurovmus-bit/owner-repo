import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { COOKIE, MAX_AGE, checkPassword, makeToken } from "@/lib/auth";

let table: Promise<unknown> | null = null;
const ensure = () => (table ??= sql`CREATE TABLE IF NOT EXISTS login_fails (ip TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now())`
  .catch((e) => { table = null; throw e; }));

const go = (req: NextRequest, to: string, cookie?: string) => {
  const h = new Headers({ Location: new URL(to, req.url).toString() });
  if (cookie !== undefined) h.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers: h });
};

/** Сыр сөздү текшерип, кирүү белгисин коёт. 15 мүнөттө 10 жолудан көп ката болсо, ошол IP бир аз күтөт. */
export async function POST(req: NextRequest) {
  const password = process.env.ADMIN_PASSWORD;
  const f = await req.formData();
  const raw = String(f.get("next") ?? "/");
  const next = raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/login") ? raw : "/";
  const back = (e: string) => go(req, `/login?e=${e}${next !== "/" ? `&next=${encodeURIComponent(next)}` : ""}`);
  if (!password) return back("bad");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
  await ensure();
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM login_fails WHERE ip = ${ip} AND at > now() - interval '15 minutes'`;
  if (n >= 10) return back("wait");
  if (!(await checkPassword(password, String(f.get("password") ?? "")))) {
    await sql`INSERT INTO login_fails (ip) VALUES (${ip})`;
    await sql`DELETE FROM login_fails WHERE at < now() - interval '1 day'`;
    return back("bad");
  }
  return go(req, next, `${COOKIE}=${await makeToken(password)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`);
}
