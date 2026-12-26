"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSetting, setSetting, sql } from "@/lib/db";
import { getWaConfig, resetWaConfigCache } from "@/lib/whatsapp";

const GRAPH = `https://graph.facebook.com/${process.env.WA_GRAPH_VERSION ?? "v24.0"}`;
const back = (msg: string) => redirect(`/connect/onboard?msg=${encodeURIComponent(msg)}`);

/** App ID жана Facebook Login for Business «Configuration ID» сактоо (экөө тең жашыруун эмес). */
export async function saveEsConfig(formData: FormData) {
  const appId = String(formData.get("app_id") ?? "").trim();
  const configId = String(formData.get("config_id") ?? "").trim();
  const bad = [appId, configId].some((v) => v && !/^\d{6,25}$/.test(v));
  if (bad) back("⚠ App ID жана Configuration ID — сандар гана болушу керек.");
  await setSetting("wa_app_id", appId);
  await setSetting("wa_es_config_id", configId);
  revalidatePath("/connect/onboard");
  back("✅ Сакталды.");
}

export type OnboardResult = { ok: boolean; log: string[] };

/**
 * Embedded Signup (coexistence) бүткөндөн кийин: code → токен, WABA/номерди сактоо,
 * колдонмону WABA'га жазуу. Эски маалымат wa_prev_* болуп сакталат (кайтаруу үчүн).
 */
export async function finishOnboarding(input: {
  code: string;
  wabaId?: string;
  phoneNumberId?: string;
  raw?: string;
}): Promise<OnboardResult> {
  const log: string[] = [];
  try {
    if (input.raw) {
      await setSetting("wa_es_last_event", input.raw.slice(0, 4000));
    }
    const appId = await getSetting("wa_app_id");
    const { appSecret } = await getWaConfig();
    if (!appId || !appSecret) return { ok: false, log: ["App ID же App secret сакталган эмес."] };

    // 1) code → бизнес токени (мөөнөтү бүтпөйт)
    const url = `${GRAPH}/oauth/access_token?client_id=${appId}&client_secret=${encodeURIComponent(appSecret)}&code=${encodeURIComponent(input.code)}`;
    const res = await fetch(url);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) {
      return { ok: false, log: [`Токен алуу катасы: ${JSON.stringify(json)}`] };
    }
    const token: string = json.access_token;
    log.push("✅ Токен алынды.");

    // 2) WABA жана номер ID'лерин аныктоо (окуядан келбесе — токен аркылуу издейбиз)
    let wabaId = input.wabaId ?? "";
    let phoneNumberId = input.phoneNumberId ?? "";
    const g = async (path: string, method = "GET", body?: unknown) => {
      const r = await fetch(`${GRAPH}/${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`${r.status}: ${JSON.stringify(j)}`);
      return j;
    };
    if (!wabaId) {
      const dbg = await g(`debug_token?input_token=${token}&access_token=${appId}|${encodeURIComponent(appSecret)}`);
      const scopes: { scope: string; target_ids?: string[] }[] = dbg?.data?.granular_scopes ?? [];
      wabaId = scopes.find((s) => s.scope === "whatsapp_business_management")?.target_ids?.[0] ?? "";
    }
    if (!wabaId) return { ok: false, log: [...log, "WABA ID табылган жок. Терезени кайра өтүңүз."] };
    log.push(`✅ WABA ID: ${wabaId}`);

    if (!phoneNumberId) {
      const nums = await g(`${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name`);
      phoneNumberId = nums?.data?.[0]?.id ?? "";
    }
    if (!phoneNumberId) return { ok: false, log: [...log, "Номер табылган жок."] };
    const info = await g(`${phoneNumberId}?fields=display_phone_number,verified_name,is_on_biz_app,platform_type`);
    log.push(`✅ Номер: ${info.display_phone_number} · ${info.verified_name} · coexistence: ${info.is_on_biz_app ? "ооба" : "жок"}`);

    // 3) Эски маалыматты сактап, жаңысын жазабыз
    const old = await getWaConfig();
    await setSetting("wa_prev_access_token", old.token);
    await setSetting("wa_prev_phone_number_id", old.phoneNumberId);
    await setSetting("wa_prev_waba_id", old.wabaId);
    // Embedded Signup берген бизнес токени ушул WABA'ны башкара алат (эски тест токени — жок),
    // ошондуктан дайыма ушул токен колдонулат.
    const useToken = token;
    await setSetting("wa_es_token", token);
    await setSetting("wa_access_token", useToken);
    await setSetting("wa_phone_number_id", phoneNumberId);
    await setSetting("wa_waba_id", wabaId);
    resetWaConfigCache();
    log.push("✅ Бот эми ушул номерде иштейт.");

    // 4) Колдонмону WABA'га жазуу — ансыз webhook'тор келбейт
    await g(`${wabaId}/subscribed_apps`, "POST");
    log.push("✅ Колдонмо WABA'га жазылды (билдирүүлөр ботко келет).");

    revalidatePath("/connect");
    return { ok: true, log };
  } catch (e) {
    log.push(`❌ ${e instanceof Error ? e.message : String(e)}`);
    return { ok: false, log };
  }
}

/**
 * Туташуудан кийин webhook жазылбай калса: Embedded Signup токенин негизги токен кылып,
 * колдонмону WABA'га кайра жазат. Meta терезесин кайра өтүүнүн кереги жок.
 */
export async function fixSubscription() {
  const esToken = await getSetting("wa_es_token");
  const wabaId = await getSetting("wa_waba_id");
  if (!esToken || !wabaId) back("⚠ Embedded Signup токени же WABA ID жок — көк баскыч аркылуу кайра туташтырыңыз.");
  const r = await fetch(`${GRAPH}/${wabaId}/subscribed_apps`, {
    method: "POST",
    headers: { Authorization: `Bearer ${esToken}` },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) back(`❌ subscribed_apps: ${r.status} ${JSON.stringify(j).slice(0, 400)}`);
  await setSetting("wa_access_token", esToken);
  resetWaConfigCache();
  revalidatePath("/connect");
  back("✅ Колдонмо WABA'га жазылды, бот жаңы токен менен иштейт. Эми башка телефондон жазып сынап көрүңүз.");
}

/**
 * Coexistence: телефондогу контакттарды жана чат тарыхын Meta'дан суратат (туташкандан кийин 24 сааттын ичинде гана).
 * Жыйынтык webhook аркылуу келет (smb_app_state_sync жана history талаалары) — тааныш кардарлар тизмеси толот.
 */
export async function syncPhoneData() {
  const { token, phoneNumberId } = await getWaConfig();
  if (!token || !phoneNumberId) back("⚠ Номер туташтырылган эмес.");
  const out: string[] = [];
  for (const syncType of ["smb_app_state_sync", "history"]) {
    const r = await fetch(`${GRAPH}/${phoneNumberId}/smb_app_data`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", sync_type: syncType }),
    });
    const j = await r.json().catch(() => ({}));
    out.push(r.ok ? `✅ ${syncType}: суралды` : `❌ ${syncType}: ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  }
  back(out.join("\n") + "\nКонтакттар бир нече мүнөттө келет — бетти кийин жаңыртып, санын караңыз.");
}

/** Менеджер телефондон жазганда (эски эреже боюнча) өчүп калган ботту бардык кардарларга кайра күйгүзөт. */
export async function enableAllBots() {
  const rows = await sql<{ id: number }[]>`
    UPDATE contacts SET ai_enabled = true, status = CASE WHEN status = 'handoff' THEN 'in_progress' ELSE status END
    WHERE ai_enabled = false AND status <> 'personal' RETURNING id`;
  revalidatePath("/");
  back(`🤖 Бот ${rows.length} кардарга кайра күйгүзүлдү.`);
}

/** Мурунку (тест) номерге кайтуу. */
export async function restorePrevious() {
  const prev = {
    token: await getSetting("wa_prev_access_token"),
    phone: await getSetting("wa_prev_phone_number_id"),
    waba: await getSetting("wa_prev_waba_id"),
  };
  if (!prev.token || !prev.phone) back("Мурунку маалымат жок.");
  await setSetting("wa_access_token", prev.token);
  await setSetting("wa_phone_number_id", prev.phone);
  await setSetting("wa_waba_id", prev.waba);
  resetWaConfigCache();
  revalidatePath("/connect");
  back("↩ Мурунку номерге кайтарылды.");
}
