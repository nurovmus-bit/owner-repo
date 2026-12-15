// Билим базасын жүктөп, тест-диалог жүргүзөт:
//   node --env-file=.env.local scripts/demo-seed.mjs db/panurtex-knowledge.md [http://localhost:3000]
import pg from "pg";
import { readFileSync } from "node:fs";

const base = process.argv[3] ?? "http://localhost:3000";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
await db.query(
  `INSERT INTO settings VALUES ('knowledge', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
  [readFileSync(process.argv[2], "utf8")],
);
const msgs = [
  "Саламатсызбы! Футболкага логотип басасыздарбы? Баасы канча?",
  "80 даана керек, кара футболка, жумага чейин үлгүрөсүздөрбү?",
  "Кепкаларга да вышивка керек, 80 даана. Жалпы канча болот?",
];
for (const text of msgs) {
  const r = await fetch(`${base}/api/dev/simulate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ waId: "996700000001", name: "Тест кардар", text, wait: true }),
  });
  console.log("simulate", r.status);
}
const msgsRes = await db.query(
  `SELECT m.sender, m.body FROM messages m JOIN contacts c ON c.id = m.contact_id
   WHERE c.wa_id = '996700000001' ORDER BY m.id`,
);
for (const m of msgsRes.rows) console.log(`[${m.sender}] ${m.body}`);
console.log((await db.query(`SELECT status, ai_enabled, need FROM contacts WHERE wa_id = '996700000001'`)).rows);
await db.end();
