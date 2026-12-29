import { sql } from "./db";
import { jobText, listOrders, logEvent, sendAlert, sendJob, teamOf, toManagers, type Order, type Staff } from "./orders";
import { WORK, dueText, stageLabel } from "./stages";
import { getVacation, reopenAt } from "./vacation";
import { bishkekDay, isWorkTime, nextWorkDay, nudgeLevel, workMinutes } from "./worktime";

const hm = (m: number) => (m < 60 ? `${m} мүнөт` : `${Math.floor(m / 60)} саат${m % 60 ? ` ${m % 60} мүнөт` : ""}`);

/** Ар 5 мүнөт сайын иштейт. Кайталанса же катар жүрсө да бир эскертме эки жолу кетпейт: ар бири базада ээленет. */
export async function runReminders(now = new Date()) {
  const res = { nudged: 0, due: 0, digest: false };
  if (!isWorkTime(now)) return res;
  // Эс алуу режими: эскертме, мөөнөт кабары, күндүк тизме кетпейт
  const vac = await getVacation(now);
  if (vac?.active) return res;
  // Эс алуудан мурун келген иш эс алуудан кийин нөлдөн эсептелет (дароо «саат сайын» эскертме кетпесин)
  const lastVac = await lastVacationEnd(now);
  const active = (await listOrders()).filter((o) => o.stage !== "done");

  for (const o of active) {
    if (!WORK[o.stage] || o.taken_by) continue;
    const min = workMinutes(lastVac && o.stage_at < lastVac ? lastVac : o.stage_at, now);
    const level = nudgeLevel(min);
    if (level <= o.nudges) continue;
    const claimed = await sql`UPDATE orders SET nudges = ${level}
      WHERE id = ${o.id} AND stage = ${o.stage} AND taken_by IS NULL AND nudges = ${o.nudges} RETURNING id`;
    if (!claimed.length) continue;
    try {
      await nudge(o, level, min);
      res.nudged++;
    } catch (e) {
      console.error(`[reminders] №${o.id}:`, e);
    }
  }

  // Күнүнө бир жолу, иш башталганда
  const today = bishkekDay(now);
  const first = await sql`INSERT INTO settings (key, value) VALUES ('orders_digest_day', ${today})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value WHERE settings.value <> EXCLUDED.value RETURNING key`;
  if (first.length && active.length) {
    res.due = await remindHolders(active, nextWorkDay(now));
    await digest(active, today);
    res.digest = true;
  }
  return res;
}

async function nudge(o: Order, level: number, min: number) {
  const team = await teamOf(o.stage);
  if (level !== 2 || o.nudges === 0) for (const s of team) await sendJob(o, s, `⏰ №${o.id} сизди күтүп жатат (${hm(min)})`);
  if (level < 2) return logEvent(o.id, `⏰ Кабыл алынган жок (${hm(min)}), кызматкерге эскертилди`);
  const who = team.length ? team.map((s) => `${s.name} +${s.wa_id}`).join("\n") : "бул этапта кызматкер жок";
  await logEvent(o.id, `⏰ Кабыл алынган жок (${hm(min)}), менеджерге билдирилди`);
  await toManagers(o, `🔴 №${o.id} кабыл алынбай жатат: ${hm(min)}\n${stageLabel(o.stage)}\n${jobText(o)}\n\n${who}`,
    `${stageLabel(o.stage)}: ${hm(min)} кабыл алынган жок`);
}

/** Мөөнөтү кийинки иш күнүнө чейин келген (же өткөн) иштер: колунда турган кишиге. */
async function remindHolders(active: Order[], until: string) {
  let n = 0;
  for (const o of active) {
    if (!o.taken_by || o.due > until || (o.pressing && o.stage === "print")) continue;
    const [s] = await sql<Staff[]>`SELECT * FROM staff WHERE id = ${o.taken_by} AND active`;
    if (!s) continue;
    await sendAlert(o, s, `⏰ Мөөнөтү: ${dueText(o.due)}`);
    n++;
  }
  return n;
}

/** Менеджерге эртең мененки тизме. */
async function digest(active: Order[], today: string) {
  const late = active.filter((o) => o.due < today).length;
  const lines = active.slice(0, 30).map((o) =>
    `${o.due < today ? "🔴" : o.due === today ? "🟡" : "⚪"} №${o.id} ${o.client.slice(0, 40)}: ${stageLabel(o.stage)}` +
    `${o.taken_name ? ` (${o.taken_name})` : WORK[o.stage] ? " (алына элек)" : ""}, ${dueText(o.due)}`);
  if (active.length > 30) lines.push(`… дагы ${active.length - 30}`);
  await toManagers(null, `☀️ Бүгүнкү заказдар: ${active.length}, кечиккени: ${late}\n\n${lines.join("\n")}`);
}

/** Жакында бүткөн эс алуунун аягы (кийинки күндүн башы), болбосо null. */
async function lastVacationEnd(now: Date): Promise<Date | null> {
  const { getSetting } = await import("./db");
  const to = (await getSetting("vacation_to", "")).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) return null;
  const end = reopenAt({ from: to, to, active: false, reopen: new Date(Date.parse(`${to}T00:00:00Z`) + 864e5).toISOString().slice(0, 10) });
  return end <= now && now.getTime() - end.getTime() < 30 * 864e5 ? end : null;
}
