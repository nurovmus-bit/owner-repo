import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { serveFile, type FileRow } from "@/lib/files";

export const maxDuration = 300;

/** Админ панели үчүн файл (proxy.ts сырсөз менен коргойт). ?dl=1 — жүктөп алуу. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const [f] = Number.isSafeInteger(id) ? await sql<FileRow[]>`SELECT * FROM files WHERE id = ${id}` : [];
  return f ? serveFile(f, req.nextUrl.searchParams.has("dl")) : new Response("Файл табылган жок", { status: 404 });
}
