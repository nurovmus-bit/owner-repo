"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setSetting } from "@/lib/db";
import { graph, resetWaConfigCache, getWaConfig, sendText, sendTemplate } from "@/lib/whatsapp";

const back = (msg: string) => redirect(`/connect?msg=${encodeURIComponent(msg)}`);

/** Meta'дан алынган маалыматты сактайт. Бош калтырылган сырдуу талаалар өзгөрбөйт. */
export async function saveWaSettings(formData: FormData) {
  const val = (k: string) => String(formData.get(k) ?? "").trim();
  await setSetting("wa_phone_number_id", val("phone_number_id"));
  await setSetting("wa_waba_id", val("waba_id"));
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
