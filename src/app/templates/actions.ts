"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setSetting } from "@/lib/db";
import { getWaConfig, graph, resetWaConfigCache } from "@/lib/whatsapp";

const back = (msg: string) => redirect(`/templates?msg=${encodeURIComponent(msg)}`);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** WhatsApp Business Management API аркылуу жаңы шаблон түзөт (POST /{waba_id}/message_templates). */
export async function createTemplate(formData: FormData) {
  const { wabaId, token } = await getWaConfig();
  if (!token || !wabaId) back("⚠ WhatsApp is not connected (token / WABA ID missing). See «WhatsApp туташтыруу».");

  const rawName = String(formData.get("name") ?? "");
  // Пробел/дефис → _, көзгө көрүнбөгөн символдор алынып ташталат
  const name = rawName.normalize("NFKC").trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/[\u200b-\u200f\ufeff]/g, "");
  const category = String(formData.get("category") ?? "UTILITY");
  const language = String(formData.get("language") ?? "ru");
  const body = String(formData.get("body") ?? "").trim();
  const examples = String(formData.get("examples") ?? "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!/^[a-z0-9_]{1,512}$/.test(name)) back(`⚠ Name: only lowercase latin letters, digits and _ (e.g. order_ready). You entered: «${rawName}» — check the keyboard layout (ENG).`);
  if (!body) back("⚠ Body text is required");
  const vars = body.match(/\{\{\d+\}\}/g) ?? [];
  if (vars.length && examples.length < new Set(vars).size)
    back(`⚠ The body has ${new Set(vars).size} variable(s) — give an example value for each, separated by |`);

  const payload = {
    name,
    category,
    language,
    components: [
      {
        type: "BODY",
        text: body,
        ...(vars.length ? { example: { body_text: [examples] } } : {}),
      },
    ],
  };

  let msg = "";
  try {
    const res = await graph(`${wabaId}/message_templates`, payload);
    msg = `✅ Template created.\n\nPOST /${wabaId}/message_templates\n${JSON.stringify(payload, null, 2)}\n\nAPI response:\n${JSON.stringify(res, null, 2)}`;
  } catch (e) {
    msg = `⚠ Meta API error:\n${errText(e)}`;
  }
  revalidatePath("/templates");
  back(msg);
}

/** Бекитилген шаблонду номерге жөнөтөт (POST /{phone_number_id}/messages, type=template). */
export async function sendTemplateTo(formData: FormData) {
  const { phoneNumberId, token } = await getWaConfig();
  if (!token || !phoneNumberId) back("⚠ WhatsApp is not connected");
  const to = String(formData.get("to") ?? "").replace(/\D/g, "");
  const [name, language] = String(formData.get("template") ?? "").split("|");
  const params = String(formData.get("params") ?? "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!to || !name) back("⚠ Choose a template and enter the phone number");

  const payload = {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name,
      language: { code: language },
      ...(params.length
        ? { components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] }
        : {}),
    },
  };
  let msg = "";
  try {
    const res = await graph(`${phoneNumberId}/messages`, payload);
    msg = `✅ Template message sent.\n\nAPI response:\n${JSON.stringify(res, null, 2)}`;
  } catch (e) {
    msg = `⚠ Meta API error:\n${errText(e)}`;
  }
  back(msg);
}

/** WABA ID'ни сакталган токен аркылуу автоматтык табат (debug_token → granular_scopes → phone_numbers). */
export async function findWabaId() {
  const { token, phoneNumberId } = await getWaConfig();
  if (!token) back("⚠ Access token is not saved (see «WhatsApp туташтыруу»)");
  let msg = "";
  try {
    type Dbg = { data?: { granular_scopes?: { scope: string; target_ids?: string[] }[] } };
    const dbg: Dbg = await graph(`debug_token?input_token=${encodeURIComponent(token)}`, undefined, "GET");
    const ids = new Set<string>();
    for (const s of dbg.data?.granular_scopes ?? [])
      if (s.scope.startsWith("whatsapp_business")) for (const id of s.target_ids ?? []) ids.add(id);
    if (!ids.size) throw new Error("token has no WhatsApp Business Account in its scopes");
    let found = "";
    for (const id of ids) {
      try {
        const nums = await graph(`${id}/phone_numbers?fields=id`, undefined, "GET");
        if ((nums.data ?? []).some((n: { id: string }) => n.id === phoneNumberId)) { found = id; break; }
      } catch { /* бул WABA'га кирүү жок — өткөрүп жиберебиз */ }
    }
    if (!found && ids.size === 1) found = [...ids][0];
    if (!found) throw new Error(`several accounts found (${[...ids].join(", ")}), none matched the phone number ID`);
    await setSetting("wa_waba_id", found);
    resetWaConfigCache();
    msg = `✅ WABA ID found and saved: ${found}`;
  } catch (e) {
    msg = `⚠ Could not find WABA ID automatically: ${errText(e)}`;
  }
  revalidatePath("/templates");
  back(msg);
}
