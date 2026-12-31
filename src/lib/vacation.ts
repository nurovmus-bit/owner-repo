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

/** Ботко: эс алуу жүрүп жатса. */
export function vacationBlock(v: Vacation | null): string {
  if (!v?.active) return ""; // бот эс алуунун биринчи күнүнөн баштап гана айтат
  return `

=== ЭС АЛУУ (эң маанилүү) ===
Цех ${fmt(v.from)} – ${fmt(v.to)} эс алууда (азыр эс алуу жүрүп жатат). ${fmt(v.reopen)} кайра иштейбиз.
- Кардар заказ берсе же мөөнөт сураса, ушуну ачык айт: заказ ${fmt(v.reopen)} баштап жасалат, мөөнөттү ошол күндөн баштап эсепте.
- Эс алуу күндөрүнө даяр болот, алып кетсеңиз болот, келиңиз деп ЭЧ КАЧАН убада берме.
- Суроолорго, баага жооп бере бер; заявканы кабыл ал — бирок мөөнөт ${fmt(v.reopen)} кийин гана.
- Эс алуу тууралуу бир маекте БИР ГАНА ЖОЛУ айт. Маекте мурун айтылган болсо, кайра жазба —
  кардар мөөнөт/качан даяр болорун кайра сураса гана кыскача эскерт.
=== /ЭС АЛУУ ===`;
}

const MONTHS_KY = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
const dm = (d: string) => { const [, m, day] = d.split("-").map(Number); return { m: m! - 1, day: day! }; };

/** Эс алуу эскертмеси кардардын тилинде (жооптун тилине карап). */
export function vacationNote(v: Vacation, sample: string): string {
  const a = dm(v.from), b = dm(v.to), r = dm(v.reopen);
  if (/[үөң]/i.test(sample)) {
    const k = (x: { m: number; day: number }) => `${x.day}-${MONTHS_KY[x.m]}`;
    return `⚠️ ${k(a)} – ${k(b)} эс алуудабыз, заказдар ${k(r)} күнүнөн баштап жасалат.`;
  }
  if (!/[а-яё]/i.test(sample)) {
    const e = (x: { m: number; day: number }) => new Date(Date.UTC(2000, x.m, x.day)).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
    return `⚠️ We are on holiday ${e(a)} – ${e(b)}; orders will be made from ${e(r)}.`;
  }
  return `⚠️ С ${fmt(v.from)} по ${fmt(v.to)} у нас выходные, заказы выполняем с ${fmt(v.reopen)}.`;
}

/** Жоопто эс алуудан кийинки күн айтылганбы (кайсы тилде болбосун). */
export function mentionsReopen(v: Vacation, text: string): boolean {
  const r = dm(v.reopen);
  const ru = fmt(v.reopen).split(" ")[1]!.slice(0, 4);
  const en = new Date(Date.UTC(2000, r.m, r.day)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
  const t = text.toLowerCase();
  return new RegExp(`${r.day}[\\s-]*(${ru}|${MONTHS_KY[r.m]!.slice(0, 4)})`, "i").test(t) || t.includes(`${en.toLowerCase()} ${r.day}`);
}

/** Жоопто мөөнөт айтылабы (1–3 күн, срок, даяр болот…). */
export const talksTerm = (t: string) =>
  /\d\s*[–-]\s*\d\s*(күн|дн|day)|срок|мөөнөт|даяр бол|будет готов|готово|ready|сколько займ|канча убакыт/i.test(t);
