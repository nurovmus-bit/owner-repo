"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sql, saveMessage, setSetting, type Contact } from "@/lib/db";
import { sendText } from "@/lib/whatsapp";

export async function sendManagerReply(contactId: number, formData: FormData) {
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return;
  const [c] = await sql<Contact[]>`SELECT * FROM contacts WHERE id = ${contactId}`;
  if (!c) return;
  const waId = await sendText(c.wa_id, text);
  await saveMessage({ contactId, direction: "out", sender: "manager", body: text, waMessageId: waId, status: "sent" });
  revalidatePath(`/c/${contactId}`);
}

export async function toggleAI(contactId: number) {
  await sql`UPDATE contacts SET ai_enabled = NOT ai_enabled,
            status = CASE WHEN status = 'handoff' AND NOT ai_enabled THEN 'in_progress' ELSE status END
            WHERE id = ${contactId}`;
  revalidatePath(`/c/${contactId}`);
}

export async function setStatus(contactId: number, formData: FormData) {
  const status = String(formData.get("status"));
  const reason = String(formData.get("lost_reason") ?? "").trim() || null;
  await sql`UPDATE contacts SET status = ${status},
            lost_reason = CASE WHEN ${status} = 'lost' THEN COALESCE(${reason}, lost_reason) ELSE lost_reason END
            WHERE id = ${contactId}`;
  revalidatePath(`/c/${contactId}`);
  revalidatePath("/");
}

export async function markSeen(contactId: number) {
  await sql`UPDATE contacts SET unread = 0 WHERE id = ${contactId}`;
}

export async function saveKnowledge(formData: FormData) {
  await setSetting("knowledge", String(formData.get("knowledge") ?? ""));
  await setSetting("bot_enabled", formData.get("bot_enabled") ? "true" : "false");
  await setSetting("personal_phone", String(formData.get("personal_phone") ?? "").trim());
  if (formData.get("agents_form")) {
    await setSetting("review_enabled", formData.get("review_enabled") ? "true" : "false");
    await setSetting("daily_report_enabled", formData.get("daily_report_enabled") ? "true" : "false");
  }
  await setSetting("partner_sew_phone", String(formData.get("partner_sew_phone") ?? "").trim().slice(0, 40));
  for (const k of ["film_cost_m", "paper_cost_m"]) {
    const v = String(formData.get(k) ?? "").trim();
    if (v === "" || (Number(v) >= 0 && Number(v) < 1e6)) await setSetting(k, v);
  }
  if (formData.has("vacation_from")) {
    const vf = String(formData.get("vacation_from") ?? "").trim(), vt = String(formData.get("vacation_to") ?? "").trim();
    const ok = (d: string) => d === "" || /^\d{4}-\d{2}-\d{2}$/.test(d);
    if (ok(vf) && ok(vt) && (!vf || !vt || vt >= vf)) {
      await setSetting("vacation_from", vf);
      await setSetting("vacation_to", vt);
    }
  }
  const dh = Number(formData.get("due_hour"));
  if (Number.isInteger(dh) && dh >= 0 && dh <= 23) await setSetting("due_hour", String(dh));
  revalidatePath("/settings");
}

/** Тамга жана блокнот боттун ачкычтары. Бош калтырылса, мурунку ачкыч сакталат; ачкыч эч качан баракка чыгарылбайт. */
const KEY_FORMAT = {
  tamga_token: { re: /^ks_[0-9a-f]{64}$/, bad: "Тамганын ачкычы туура эмес: ал ks_ менен башталып, андан кийин 64 белги болушу керек. Сакталган жок." },
  notebook_token: { re: /^[A-Za-z0-9_-]{43}$/, bad: "Блокноттун ачкычы туура эмес: ал так 43 белги (тамга, сан, - же _) болушу керек. Сакталган жок." },
} as const;
const back = (msg: string) => redirect(`/settings?int=${encodeURIComponent(msg)}#integrations`);

export async function saveIntegrations(formData: FormData) {
  for (const k of ["tamga_token", "notebook_token"] as const) {
    // Көчүргөндө кошулуп калган боштук, тырмакча же "Bearer" алынып ташталат
    const v = String(formData.get(k) ?? "").replace(/^\s*(Bearer\s+)?["'`]?|["'`]?\s*$/g, "");
    if (formData.get(`${k}_clear`)) await setSetting(k, "");
    else if (v) {
      if (!KEY_FORMAT[k].re.test(v)) back(KEY_FORMAT[k].bad);
      await setSetting(k, v);
    }
  }
  const url = String(formData.get("notebook_url") ?? "").trim().replace(/\/+$/, "");
  if (!url || /^https:\/\/[\w.-]+$/.test(url)) await setSetting("notebook_url", url);
  const { checkConnections } = await import("@/lib/sync");
  const r = await checkConnections();
  const line = (name: string, s: string) => (s === "ok" ? `✅ ${name} туташты` : `❌ ${name}: ${s}`);
  revalidatePath("/settings");
  back(`${line("Тамга", r.tamga)}\n${line("Блокнот", r.notebook)}`);
}
