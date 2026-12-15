// Колдонуу: node --env-file=.env.local scripts/migrate.mjs
// Миграция үчүн Neon'дун түз (unpooled) подключениеси колдонулат.
import pg from "pg";
import { readFileSync } from "node:fs";

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.warn("⚠ DATABASE_URL жок — миграция өткөрүлүп жиберилди");
  process.exit(0);
}
const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  await client.query(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  console.log("✔ Маалымат базасы даяр");
  await client.end();
} catch (err) {
  // Vercel'де база жеткиликтүү болушу керек: ката болсо build токтойт.
  if (process.env.VERCEL) throw err;
  console.warn(`⚠ Локалдык миграция аткарылган жок (${err.code ?? err.message}) — build уланат`);
}
