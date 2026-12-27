/** Цехтин иш убактысы: 09:00–18:00 (Бишкек, UTC+6), жума — эс алуу. */
const OPEN = 9 * 60, CLOSE = 18 * 60, OFF_DAY = 5, DAY = 864e5, TZ = 6 * 36e5;

export function isWorkTime(now = new Date()): boolean {
  const t = new Date(now.getTime() + TZ);
  const m = t.getUTCHours() * 60 + t.getUTCMinutes();
  return t.getUTCDay() !== OFF_DAY && m >= OPEN && m < CLOSE;
}

/** Эки убакыттын ортосундагы иш мүнөттөрү: түн жана жума эсептелбейт. */
export function workMinutes(from: Date, to = new Date()): number {
  const a = from.getTime() + TZ, b = to.getTime() + TZ;
  let sum = 0;
  for (let d = Math.floor(a / DAY) * DAY; d < b; d += DAY) {
    if (new Date(d).getUTCDay() === OFF_DAY) continue;
    sum += Math.max(0, Math.min(b, d + CLOSE * 6e4) - Math.max(a, d + OPEN * 6e4));
  }
  return Math.floor(sum / 6e4);
}

export const bishkekDay = (now: Date) => new Date(now.getTime() + TZ).toISOString().slice(0, 10);

/** Кийинки иш күнү: бейшембиде — ишемби (жума эс алуу). */
export function nextWorkDay(now: Date): string {
  let t = now.getTime() + DAY;
  if (new Date(t + TZ).getUTCDay() === OFF_DAY) t += DAY;
  return bishkekDay(new Date(t));
}

/** Кабыл алынбаган иш: 0 — эрте, 1 — 15 мүн (кызматкерге), 2 — 30 мүн (менеджерге), 3+ — андан ары саат сайын (экөөнө тең). */
export const FIRST_NUDGE = 15;
export const nudgeLevel = (min: number) => (min < FIRST_NUDGE ? 0 : min < 30 ? 1 : 2 + Math.floor((min - 30) / 60));
