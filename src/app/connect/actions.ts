"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setSetting } from "@/lib/db";
import { graph, resetWaConfigCache, getWaConfig, sendText, sendTemplate } from "@/lib/whatsapp";

const back = (msg: string) => redirect(`/connect?msg=${encodeURIComponent(msg)}`);

/** Meta'дан алынган маалыматты сактайт. Бош калтырылган сырдуу талаалар өзгөрбөйт. */
export async function saveWaSettings(formData: FormData) {
  const val = (k: string) => String(formData.get(k) ?? "").trim();
  // Phone number ID жана WABA ID — узун сандар (10–20 цифра), телефон номери эмес.
  // Туура эмес маани сакталбайт (талаа тазаланат), калган талаалар баары бир сакталат.
  const warnings: string[] = [];
  for (const [k, key, label] of [
    ["phone_number_id", "wa_phone_number_id", "Phone number ID"],
    ["waba_id", "wa_waba_id", "WABA ID"],
  ] as const) {
    const v = val(k);
    if (v && !/^\d{10,20}$/.test(v)) {
      warnings.push(`${label} туура эмес («${v}») — бул телефон номери, ал эми Meta'дагы узун сан ID керек. Талаа тазаланды.`);
      await setSetting(key, "");
    } else {
      await setSetting(key, v);
    }
  }
  if (val("access_token")) await setSetting("wa_access_token", val("access_token"));
  if (val("app_secret")) await setSetting("wa_app_secret", val("app_secret"));
  resetWaConfigCache();

  // Колдонмону WABA'га жазылтуу: мунсуз Meta webhook жөнөтпөйт
  let note = "✅ Сакталды.";
  const { wabaId } = await getWaConfig();
  if (wabaId) {
    try {
      await graph(`${wabaId}/subscribed_apps`);
      note += " Колдонмо WABA'га жазылды (webhook'тор келет).";
    } catch (e) {
      note += ` ⚠ WABA'га жазылуу катасы: ${e instanceof Error ? e.message : e}`;
    }
  }
  if (warnings.length) note += " ⚠ " + warnings.join(" ");
  revalidatePath("/connect");
  back(note);
}

export async function sendTest(formData: FormData) {
  const to = String(formData.get("to") ?? "").replace(/\D/g, "");
  const mode = String(formData.get("mode"));
  if (!to) back("⚠ Номерди жазыңыз (996XXXXXXXXX)");
  let msg: string;
  try {
    if (mode === "template") {
      await sendTemplate(to, "hello_world");
      msg = `✅ hello_world шаблону +${to} номерине жөнөтүлдү`;
    } else {
      await sendText(to, "Салам! Бул Panurtex AI-менеджеринин тест билдирүүсү ✅");
      msg = `✅ Текст +${to} номерине жөнөтүлдү`;
    }
  } catch (e) {
    msg = `❌ ${e instanceof Error ? e.message : e}`;
  }
  back(msg);
}
