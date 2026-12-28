"use server";

import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { TPL_ALERT, TPL_DESIGN, TPL_JOB, TPL_LANG, TPL_READY, newToken, normPhone } from "@/lib/orders";
import { ROLES } from "@/lib/stages";
import { ensureSync } from "@/lib/sync";
import { adminUrl } from "@/lib/telegram";
import { getWaConfig, graph } from "@/lib/whatsapp";

const back = (msg: string): never => redirect(`/staff?msg=${encodeURIComponent(msg)}`);

export async function addStaff(f: FormData) {
  const name = String(f.get("name") ?? "").trim();
  const role = String(f.get("role") ?? "");
  const wa = normPhone(String(f.get("phone") ?? ""));
  if (!name || !Object.hasOwn(ROLES, role)) back("⚠ Атын жана кызматын көрсөтүңүз");
  if (!/^\d{11,15}$/.test(wa)) back("⚠ Номер туура эмес. Мисалы: 0700 123 456");
  const rows = await sql`INSERT INTO staff (name, role, wa_id, token) VALUES (${name}, ${role}, ${wa}, ${newToken()})
    ON CONFLICT (wa_id) WHERE active DO NOTHING RETURNING id`;
  back(rows.length ? `✅ ${name} кошулду` : "⚠ Бул номер башка кызматкерде бар");
}

/** Кызматкер кетсе: шилтемеси дароо иштебей калат, алган иштери бошойт. */
export async function removeStaff(id: number) {
  await sql`UPDATE staff SET active = false WHERE id = ${id}`;
  await sql`UPDATE orders SET taken_by = NULL, stage_at = now(), nudges = 0 WHERE taken_by = ${id} AND stage <> 'done'`;
  back("✅ Өчүрүлдү");
}

export async function renewLink(id: number) {
  await sql`UPDATE staff SET token = ${newToken()} WHERE id = ${id}`;
  back("✅ Жаңы шилтеме түзүлдү, эскиси иштебейт");
}

/** Meta'га шаблондорду бекитүүгө жөнөтөт: жаңы иш, кардарга «даяр» жана «макет даяр», эскертме. Бар болгондорун кайра жөнөтпөйт. */
export async function createTemplates() {
  const { wabaId, token } = await getWaConfig();
  if (!token || !wabaId) back("⚠ WhatsApp туташкан эмес (токен же WABA ID жок)");
  const list = [
    {
      name: TPL_JOB, language: TPL_LANG, category: "UTILITY",
      components: [
        { type: "BODY", text: "Жаңы иш: №{{1}}. {{2}}. Мөөнөтү: {{3}}. Кабыл алсаңыз, баскычты басыңыз.",
          example: { body_text: [["142", "Желек 1 × 2 м, 5 даана", "Эртең"]] } },
        { type: "BUTTONS", buttons: [
          { type: "QUICK_REPLY", text: "Кабыл алдым" },
          { type: "URL", text: "Иштеримди ачуу", url: adminUrl("/w/{{1}}"), example: [adminUrl("/w/example")] },
        ] },
      ],
    },
    {
      name: TPL_READY, language: TPL_LANG, category: "UTILITY",
      components: [{ type: "BODY", text: "Саламатсызбы, {{1}}! №{{2}} заказыңыз даяр, алып кетсеңиз болот. Panurtex",
        example: { body_text: [["Айбек", "142"]] } }],
    },
    {
      name: TPL_DESIGN, language: TPL_LANG, category: "UTILITY",
      components: [
        { type: "BODY", text: "Саламатсызбы, {{1}}! №{{2}} заказыңыздын макети даяр. Көрүү үчүн баскычты басыңыз. Panurtex",
          example: { body_text: [["Айбек", "142"]] } },
        { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Макетти көрүү" }] },
      ],
    },
    {
      name: TPL_ALERT, language: TPL_LANG, category: "UTILITY",
      components: [{ type: "BODY", text: "Panurtex эскертмеси. Заказ №{{1}}: {{2}}. Абалы: {{3}}. Текшерип коюңуз.",
        example: { body_text: [["142", "Желек 1 × 2 м, 5 даана", "Печать: 30 мүнөт кабыл алынган жок"]] } }],
    },
  ];
  const out: string[] = [];
  const have = new Map<string, string>();
  try {
    const r = await graph(`${wabaId}/message_templates?fields=name,status&limit=200`, undefined, "GET");
    for (const t of r.data ?? []) have.set(t.name, t.status);
  } catch { /* тизме алынбаса, Meta кайталанганын өзү четке кагат */ }
  for (const t of list) {
    if (have.has(t.name)) {
      out.push(`✓ ${t.name}: мурунтан бар, ${have.get(t.name)}`);
      continue;
    }
    try {
      const r = await graph(`${wabaId}/message_templates`, t);
      out.push(`✅ ${t.name}: ${r.status ?? "жөнөтүлдү"}`);
    } catch (e) {
      out.push(`⚠ ${t.name}: ${e instanceof Error ? e.message : e}`);
    }
  }
  back(out.join("\n"));
}

/** Кызматкерди Тамгадагы кызматкер менен байлоо: анын акысы Тамганын айлык бөлүмүнө ошол кишиге түшөт. */
export async function linkTamga(id: number, f: FormData) {
  await ensureSync();
  const w = String(f.get("worker") ?? "").trim().slice(0, 100);
  await sql`UPDATE staff SET tamga_worker_id = ${w || null} WHERE id = ${id}`;
  back(w ? "✅ Тамга менен байланды" : "✅ Байланыш алынды");
}
