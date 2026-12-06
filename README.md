# Conurtex · WhatsApp AI-менеджер

Кардарлар WhatsApp'ка жазат → AI-менеджер (кыргызча/орусча) жооп берет, лидди квалификациялайт,
керек болсо тирүү менеджерге өткөрөт. Менеджерлер бардык диалогду бир панелден көрөт.

## Этаптар
- [x] **Этап 0–1:** каркас, Meta webhook, AI-менеджер, Inbox, тест-чат, аналитика, билим базасы
- [ ] **Этап 2:** Vercel'ге жайгаштыруу + Neon Postgres
- [ ] **Этап 3:** Conurtex'тин WhatsApp Business номерин Meta Cloud API'ге туташтыруу (coexistence)
- [ ] **Этап 4:** үн билдирүүлөрдү чыныгы WhatsApp'та текшерүү, follow-up эскертмелер
- [ ] **Этап 5:** менеджерлердин аккаунттары жана ролдору, Telegram/Instagram эскертмелери

## Локалдык иштетүү
```
cp .env.example .env.local   # DATABASE_URL жана башкаларды толтуруңуз
node --env-file=.env.local scripts/migrate.mjs
npm run dev
```
http://localhost:3000/test — тест-чат (WhatsApp туташпаса деле иштейт).

## Түзүлүшү
- `src/app/api/whatsapp/webhook` — Meta webhook (GET текшерүү, POST билдирүүлөр, колтамга текшерүү)
- `src/lib/inbound.ts` — билдирүүлөрдү иштетүү, үндү текстке айландыруу, AI жоопту чакыруу
- `src/lib/ai.ts` — AI-менеджер: промпт, `update_lead` жана `handoff_to_manager` куралдары
- `src/lib/whatsapp.ts` — Cloud API: жөнөтүү, "окулду"/"жазып жатат", медиа, webhook талдоо
- `db/schema.sql` — contacts, messages, settings
