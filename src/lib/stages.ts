/** Заказдын этаптары. Клиентте да, серверде да колдонулат (базага кайрылбайт). */
export const STAGES = [
  { key: "new", label: "Жаңы заказ", who: "Менеджер" },
  { key: "design", label: "Дизайн", who: "Дизайнер" },
  { key: "approve", label: "Макетти бекитүү", who: "Кардар менен менеджер" },
  { key: "print", label: "Печать", who: "Печатник" },
  { key: "cal", label: "Каландр", who: "Каландрчы" },
  { key: "sew", label: "Тигүү", who: "Тигүүчү" },
  { key: "ready", label: "Тапшырууга даяр", who: "Менеджер" },
  { key: "done", label: "Тапшырылды", who: "Бүткөн заказдар" },
] as const;
export type Stage = (typeof STAGES)[number]["key"];

export const ROLES: Record<string, string> = {
  design: "Дизайнер", print: "Печатник", cal: "Каландрчы", sew: "Тигүүчү", mgr: "Менеджер",
};
/** Цехтин этаптары: кызматкер кабыл алып, бүтүрөт. */
export const WORK: Partial<Record<Stage, string>> = {
  design: "Дизайн бүттү", print: "Печать бүттү", cal: "Каландр бүттү", sew: "Тигүү бүттү",
};

export const stageLabel = (k: string) => STAGES.find((s) => s.key === k)?.label ?? k;

/** DTF: печать гана. Сублимация/кездеме: + каландр. Желек: + каландр + тигүү. */
export function buildRoute(o: { design: boolean; approve?: boolean; print?: boolean; cal: boolean; sew: boolean }): Stage[] {
  return STAGES.map((s) => s.key).filter((k) =>
    k === "design" ? o.design : k === "approve" ? o.approve ?? o.design : k === "print" ? o.print !== false : k === "cal" ? o.cal : k === "sew" ? o.sew : true);
}
export const nextStage = (route: Stage[], s: Stage): Stage | undefined => route[route.indexOf(s) + 1];
export const prevStage = (route: Stage[], s: Stage): Stage | undefined => route[route.indexOf(s) - 1];

export const som = (n: number) => `${String(n).replace(/\B(?=(\d{3})+$)/g, "\u00a0")}\u00a0сом`;
/** Бишкек боюнча бүгүнкү күн + n, YYYY-MM-DD */
export const dayPlus = (n = 0) =>
  new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", { timeZone: "Asia/Bishkek" });
export const daysTo = (d: string) => Math.round((Date.parse(d) - Date.parse(dayPlus())) / 864e5);
export const dm = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}`;
export const dueText = (d: string) => {
  const n = daysTo(d);
  return n < 0 ? `${-n} күн кечикти` : n === 0 ? "Бүгүн" : n === 1 ? "Эртең" : `${dm(d)} чейин`;
};
