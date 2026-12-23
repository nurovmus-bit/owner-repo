/** Ачык юридикалык барактар (Meta талап кылат): админ layout'сыз жөнөкөй HTML. */
export const COMPANY = "ОсОО «ПАНУРТЕКС»";
export const ADDRESS = "Кыргызская Республика, г. Бишкек, ул. Иманалы Айдарбекова, 208";
export const PHONE = "+996 705 605 111";

export function legalPage(title: string, bodyHtml: string): Response {
  const html = `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — PANURTEX</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:760px;margin:0 auto;padding:32px 20px;line-height:1.6;color:#1e293b}
h1{font-size:1.6rem;margin-bottom:.2rem}h2{font-size:1.15rem;margin-top:1.8rem}
.muted{color:#64748b;font-size:.9rem}a{color:#047857}footer{margin-top:3rem;border-top:1px solid #e2e8f0;padding-top:1rem}
</style></head><body>
<h1>${title}</h1>
<p class="muted">${COMPANY} · Обновлено: 23 декабря 2026 г.</p>
${bodyHtml}
<footer class="muted">${COMPANY}, ${ADDRESS}. Тел./WhatsApp: ${PHONE}. Сайт: <a href="https://panurtex.pro">panurtex.pro</a><br>
<a href="/privacy">Политика конфиденциальности</a> · <a href="/terms">Пользовательское соглашение</a> · <a href="/data-deletion">Удаление данных</a></footer>
</body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
