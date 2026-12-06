// Демо билим базасын жүктөп, тест-диалог жүргүзөт: node scripts/demo-seed.mjs <kb-file>
import postgres from "postgres";
import { readFileSync } from "node:fs";
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
await sql`INSERT INTO settings VALUES ('knowledge', ${readFileSync(process.argv[2], "utf8")})
          ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
const msgs = [
  "Саламатсызбы! Жумушчу комбинезон тигесиздерби? Баасы канча?",
  "Бизге 60 даана керек, курулуш компаниясыбыз. Канча күндө даяр болот?",
  "Логотип да салса болобу? Менеджер менен сүйлөшсөм болобу, келишим түзгөнү жатабыз",
];
for (const text of msgs) {
  const r = await fetch("http://localhost:3000/api/dev/simulate", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ waId: "996700000001", name: "Тест кардар", text, wait: true }),
  });
  console.log(r.status);
}
for (const m of await sql`SELECT sender, body FROM messages ORDER BY id`) console.log(`[${m.sender}] ${m.body}`);
console.log(await sql`SELECT status, ai_enabled, need, handoff_reason FROM contacts`);
await sql.end();
