"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSetting, setSetting } from "@/lib/db";
import { getWaConfig, graph, resetWaConfigCache } from "@/lib/whatsapp";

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
  redirectUri?: string;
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
    const url = `${GRAPH}/oauth/access_token?client_id=${appId}&client_secret=${encodeURIComponent(appSecret)}&code=${encodeURIComponent(input.code)}${input.redirectUri ? `&redirect_uri=${encodeURIComponent(input.redirectUri)}` : ""}`;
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
    // Туруктуу (системалык колдонуучунун) токени жаңы номерге жетсе — ошону калтырабыз,
    // анткени Embedded Signup токени 60 күндө бүтүшү мүмкүн.
    let useToken = token;
    if (old.token) {
      const r = await fetch(`${GRAPH}/${phoneNumberId}?fields=id`, { headers: { Authorization: `Bearer ${old.token}` } });
      if (r.ok) {
        useToken = old.token;
        log.push("✅ Туруктуу токен жаңы номерге да жетет — ошол колдонулат.");
      } else {
        log.push("⚠ Жаңы токен колдонулат (60 күн). Кийин системалык колдонуучуга WABA'ны кошуп, туруктуу токенге которобуз.");
      }
    }
    await setSetting("wa_es_token", token);
    await setSetting("wa_access_token", useToken);
    await setSetting("wa_phone_number_id", phoneNumberId);
    await setSetting("wa_waba_id", wabaId);
    resetWaConfigCache();
    log.push("✅ Бот эми ушул номерде иштейт.");

    // 4) Колдонмону WABA'га жазуу — ансыз webhook'тор келбейт
    await graph(`${wabaId}/subscribed_apps`);
    log.push("✅ Колдонмо WABA'га жазылды (билдирүүлөр ботко келет).");

    revalidatePath("/connect");
    return { ok: true, log };
  } catch (e) {
    log.push(`❌ ${e instanceof Error ? e.message : String(e)}`);
    return { ok: false, log };
  }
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
