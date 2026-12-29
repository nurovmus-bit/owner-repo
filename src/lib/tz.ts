/** Тапшырма (ТЗ): ар бир иштин түрүнө өз талаалары. Клиентте да, серверде да колдонулат (базага кайрылбайт). */
export type Tz = Record<string, string>;
export type TzField = { k: string; t: string; type?: "text" | "area" | "choice" | "multi" | "places"; opts?: string[]; ph?: string };

export const PLACES = ["Алды", "Арты", "Сол көкүрөк", "Оң көкүрөк", "Сол жең", "Оң жең", "Башка жер"];
const P = (i: number) => `p${i}`;

const COMMON_TOP: TzField[] = [{ k: "what", t: "Эмне басылат", ph: "Мисалы, PANURTEX логотиби, астында «Мы печатаем эмоции»" }];
const COMMON_END: TzField[] = [
  { k: "link", t: "Макеттин шилтемеси же папкасы", ph: "https://drive.google.com/… же D:\\Печать\\№7" },
  { k: "note", t: "Комментарий", type: "area", ph: "Түсү, температура, этият болуу керек жерлер…" },
];

export const TZ_KINDS: { v: string; t: string; fields: TzField[] }[] = [
  { v: "dtf_wear", t: "DTF · кийимге", fields: [
    { k: "model", t: "Модели / дизайн", ph: "Moncler логотиби, көкүрөктө" },
    { k: "places", t: "Кайсы жерге жана өлчөмү", type: "places" },
    { k: "item", t: "Буюм", ph: "Пахта футболка, 180 г" },
    { k: "colors", t: "Түстөрү, размерлери жана саны", type: "area", ph: "Ак — 600: S-100 M-300 L-200\nКара — 400: M-200 L-200" },
  ] },
  { v: "dtf_sticker", t: "DTF · пленка (рулон, наклейка)", fields: [
    { k: "st_size", t: "Бир наклейканын өлчөмү", ph: "8 × 8 см" },
    { k: "st_n", t: "Канча даана", ph: "500" },
    { k: "st_cut", t: "Кесүү", type: "choice", opts: ["Ар бирин өзүнчө кесүү", "Рулон бойдон, кеспей"] },
    { k: "st_len", t: "Жалпы узундугу, м (болжол)", ph: "3" },
  ] },
  { v: "sub_roll", t: "Сублимация · рулон бойдон", fields: [
    { k: "fabric", t: "Кездеменин түрү", ph: "Бифлекс, атлас, габардин…" },
    { k: "width", t: "Ширинеси", ph: "1.5 м" },
    { k: "meters", t: "Канча метр", ph: "20" },
    { k: "repeat", t: "Сүрөтү", type: "choice", opts: ["Кайталанма (паттерн)", "Ар бир метр өзүнчө"] },
    { k: "own", t: "Кездеме кимдики", type: "choice", opts: ["Биздин кездеме", "Кардардын кездемеси"] },
  ] },
  { v: "sub_cut", t: "Сублимация · крой", fields: [
    { k: "garment", t: "Буюм", type: "choice", opts: ["Футболка", "Поло", "Шорты", "Спорт форма", "Худи", "Башка"] },
    { k: "parts", t: "Деталдары", type: "multi", opts: ["Алды", "Арты", "Сол жең", "Оң жең", "Жака", "Башка"] },
    { k: "fabric", t: "Кездеменин түрү", ph: "Бифлекс, кулирка…" },
    { k: "pattern", t: "Лекала файлы (шилтеме)", ph: "https://drive.google.com/…" },
    { k: "sizes", t: "Размерлер жана саны", ph: "48-3 · 50-5 · 52-2" },
    { k: "names", t: "Аты-жөнү, номери, размери (ар бири жаңы сапта)", type: "area", ph: "Асанов 10 · 48\nУсенов 7 · 50" },
  ] },
  { v: "flag", t: "Желек", fields: [
    { k: "sides", t: "Басылышы", type: "choice", opts: ["Бир тарабы", "Эки тарабы"] },
    { k: "hang", t: "Илинчиги", type: "choice", opts: ["Түтүк (карман)", "Люверс", "Жип / шнур", "Жок"] },
  ] },
];

export const tzFields = (kind: string) => [...COMMON_TOP, ...(TZ_KINDS.find((x) => x.v === kind)?.fields ?? []), ...COMMON_END];
export const tzKindLabel = (k?: string) => TZ_KINDS.find((x) => x.v === k)?.t ?? "";
export const defaultTzKind = (method?: string | null, unit?: string | null) =>
  method === "DTF" && unit === "meter" ? "dtf_sticker" : method === "Сублимация" ? (unit === "meter" ? "sub_roll" : "sub_cut") : method === "flag" ? "flag" : method === "sewing" ? "sub_cut" : "dtf_wear";

/** Белгиленген жерлер жана өлчөмдөрү: [["Алды","25×30"], …] */
export const tzPlaces = (tz: Tz) =>
  PLACES.map((p, i) => [tz[`${P(i)}_on`] === "1" ? (i === 6 && tz.p6_name ? tz.p6_name : p) : "", tz[`${P(i)}_size`] ?? ""] as const).filter(([p]) => p);

/** Талаалардын маанилери (бош эмес), көрсөтүү үчүн: [["Буюм","ак футболка"], …] */
export function tzRows(tz: Tz): [string, string][] {
  return tzFields(tz.kind).filter((f) => f.type !== "places" && f.k !== "link" && f.k !== "what" && f.k !== "note" && tz[f.k]?.trim())
    .map((f) => [f.t, tz[f.k].trim()]);
}
export const tzFilled = (tz?: Tz | null) => Boolean(tz && (tz.what?.trim() || tzPlaces(tz).length || tzRows(tz).length || tz.note?.trim()));

/** WhatsApp кабары үчүн кыскача: бир нече сап. */
export function tzText(tz?: Tz | null, link?: string | null) {
  if (!tz || !tzFilled(tz)) return link ? `🔗 ${link}` : "";
  const pl = tzPlaces(tz).map(([p, s]) => (s ? `${p} ${s}` : p)).join(" · ");
  return [
    `📋 ТЗ: ${tzKindLabel(tz.kind)}`, tz.what?.trim(), pl,
    ...tzRows(tz).map(([t, v]) => `${t}: ${v.replace(/\n+/g, "; ")}`),
    tz.note?.trim() && `💬 ${tz.note.trim()}`, link && `🔗 ${link}`,
  ].filter(Boolean).join("\n").slice(0, 900);
}

/** Формадан ТЗни окуйт (тек белгилүү талаалар, узундугу чектелет). */
export function tzFromForm(f: FormData): Tz {
  const kind = String(f.get("tz_kind") ?? "");
  const kd = TZ_KINDS.some((x) => x.v === kind) ? kind : "dtf_wear";
  const tz: Tz = { kind: kd };
  const put = (k: string, max = 300) => { const v = String(f.get(`tz_${k}`) ?? "").trim().slice(0, max); if (v) tz[k] = v; };
  for (const fl of tzFields(kd)) {
    if (fl.k === "link") continue; // print_link мамычасында сакталат
    if (fl.type === "multi") {
      const v = f.getAll(`tz_${fl.k}`).map(String).filter((x) => fl.opts?.includes(x)).join(", ");
      if (v) tz[fl.k] = v;
      continue;
    }
    if (fl.type !== "places") { put(fl.k, fl.type === "area" ? 2000 : 300); continue; }
    PLACES.forEach((_, i) => { put(`${P(i)}_on`, 1); if (tz[`${P(i)}_on`]) put(`${P(i)}_size`, 40); });
    if (tz.p6_on) put("p6_name", 40);
  }
  return tz;
}
