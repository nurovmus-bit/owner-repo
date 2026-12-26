"use server";

import { revalidatePath } from "next/cache";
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
  revalidatePath("/settings");
}
