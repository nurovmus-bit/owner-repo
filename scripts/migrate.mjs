// Колдонуу: DATABASE_URL=... node scripts/migrate.mjs
import postgres from "postgres";
import { readFileSync } from "node:fs";

const url = process.env.DATABASE_URL;
if (!url) {
  console.warn("⚠ DATABASE_URL жок — миграция өткөрүлүп жиберилди");
  process.exit(0);
}
const sql = postgres(url, { max: 1 });
await sql.unsafe(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
console.log("✔ Маалымат базасы даяр");
await sql.end();
