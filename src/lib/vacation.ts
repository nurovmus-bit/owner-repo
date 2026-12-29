import { getSetting } from "./db";
import { bishkekDay } from "./worktime";

export type Vacation = { from: string; to: string; active: boolean; reopen: string };

const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("ru-RU", { day: "numeric", month: "long", timeZone: "UTC" });
const addDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);

/** Жөндөөлөрдөгү эс алуу күндөрү. Бүткөн же жазылбаган болсо — null (режим өзү өчөт). */
export async function getVacation(now = new Date()): Promise<Vacation | null> {
  const from = (await getSetting("vacation_from", "")).trim();
  const to = (await getSetting("vacation_to", "")).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return null;
  const today = bishkekDay(now);
  if (today > to) return null;
  return { from, to, active: today >= from, reopen: addDay(to) };
}

/** Эс алуудан кийинки биринчи күндүн башы (Бишкек 00:00), UTC убакыт менен. */
export const reopenAt = (v: Vacation) => new Date(Date.parse(`${v.reopen}T00:00:00Z`) - 6 * 36e5);

/** Ботко: эс алуу жакындап калса же жүрүп жатса. */
export function vacationBlock(v: Vacation | null, now = new Date()): string {
  if (!v) return "";
  const soon = Date.parse(`${v.from}T00:00:00Z`) - now.getTime() < 14 * 864e5;
  if (!v.active && !soon) return "";
  return `

=== ЭС АЛУУ (эң маанилүү) ===
Цех ${fmt(v.from)} – ${fmt(v.to)} эс алууда${v.active ? " (азыр эс алуу жүрүп жатат)" : ""}. ${fmt(v.reopen)} кайра иштейбиз.
- Кардар заказ берсе же мөөнөт сураса, ушуну ачык айт: заказ ${fmt(v.reopen)} баштап жасалат, мөөнөттү ошол күндөн баштап эсепте.
- Эс алуу күндөрүнө даяр болот, алып кетсеңиз болот, келиңиз деп ЭЧ КАЧАН убада берме.
- Суроолорго, баага жооп бере бер; заявканы кабыл ал — бирок мөөнөт ${fmt(v.reopen)} кийин гана.
=== /ЭС АЛУУ ===`;
}
