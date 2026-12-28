/** Ыкмага жараша адаттагы этаптар (кардар тарапта да колдонулат, базага кайрылбайт). */
export const defaultStages = (route: string) => ({
  print: route !== "design", cal: route === "sub" || route === "flag", sew: route === "flag" || route === "sew",
});
