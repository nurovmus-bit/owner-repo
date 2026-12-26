import { headers } from "next/headers";
import { getSetting } from "@/lib/db";
import { getWaConfig } from "@/lib/whatsapp";
import Onboard from "./Onboard";
import { restorePrevious, saveEsConfig } from "./actions";

export const dynamic = "force-dynamic";

function dialogUrl(appId: string, configId: string, redirectUri: string) {
  const q = new URLSearchParams({
    client_id: appId,
    config_id: configId,
    response_type: "code",
    override_default_response_type: "true",
    redirect_uri: redirectUri,
    extras: JSON.stringify({ setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" }),
  });
  return `https://www.facebook.com/${process.env.WA_GRAPH_VERSION ?? "v24.0"}/dialog/oauth?${q}`;
}

export default async function OnboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const msg = (await searchParams).msg;
  const host = (await headers()).get("host");
  const appId = (await getSetting("wa_app_id")) || "2031434847525949";
  const configId = await getSetting("wa_es_config_id");
  const hasPrev = Boolean(await getSetting("wa_prev_phone_number_id"));
  const { appSecret } = await getWaConfig();

  return (
    <div className="h-full overflow-y-auto p-8 max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">📱 Чыныгы номерди туташтыруу (coexistence)</h1>
      {msg && <div className="rounded-xl bg-white border px-4 py-3 text-sm whitespace-pre-wrap">{String(msg)}</div>}

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-2 text-sm">
        <h2 className="font-semibold">Meta&apos;да бир жолу коюлуучу маалымат</h2>
        <div>Facebook Login for Business → Settings → <b>Allowed domains for the JavaScript SDK</b> жана App settings → Basic → <b>App domains</b>:</div>
        <code className="block rounded-lg bg-slate-100 px-3 py-2 select-all">https://{host}</code>
      </section>

      <section className="bg-white rounded-2xl p-6 shadow-sm">
        <h2 className="font-semibold mb-3">1. App ID жана Configuration ID</h2>
        <form action={saveEsConfig} className="grid gap-3">
          <label className="text-sm">App ID
            <input name="app_id" defaultValue={appId} inputMode="numeric" autoComplete="off" className="mt-1 w-full border rounded-lg px-3 py-2" />
          </label>
          <label className="text-sm">Configuration ID (Facebook Login for Business → Configurations)
            <input name="config_id" defaultValue={configId} inputMode="numeric" autoComplete="off" placeholder="мисалы 1234567890123456" className="mt-1 w-full border rounded-lg px-3 py-2" />
          </label>
          <button className="justify-self-start rounded-xl bg-emerald-600 text-white px-6 py-2">Сактоо</button>
        </form>
      </section>

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-3">
        <h2 className="font-semibold">2. Туташтыруу</h2>
        {!appSecret ? (
          <div className="text-amber-700 text-sm">Адегенде «WhatsApp туташтыруу» бетинде App secret сактаңыз.</div>
        ) : !configId ? (
          <div className="text-amber-700 text-sm">Адегенде Configuration ID сактаңыз.</div>
        ) : (
          <>
            <p className="text-sm text-slate-500">
              Телефонуңуз жаныңызда болсун: Meta терезесинде «WhatsApp Business колдонмосун туташтыруу» тандалып, телефондогу
              WhatsApp Business&apos;те QR-код сканерленет. Тарыхты бөлүшүү сурашса — «Бөлүшүү».
            </p>
            <Onboard appId={appId} configId={configId} />
            <div className="border-t pt-3 space-y-2 text-sm">
              <div className="text-slate-500">Терезе ачылбаса — Meta барагын ушул эле өтмөктө ачуу:</div>
              <a
                href={dialogUrl(appId, configId, `https://${host}/connect/onboard/callback`)}
                className="inline-block rounded-xl bg-slate-800 text-white px-6 py-3 font-medium"
              >
                ↪ Meta барагы аркылуу туташтыруу
              </a>
              <div className="text-xs text-slate-500">
                Бир жолу: Facebook Login for Business → Settings → <b>Valid OAuth Redirect URIs</b>:
                <code className="block mt-1 rounded-lg bg-slate-100 px-3 py-2 select-all">https://{host}/connect/onboard/callback</code>
              </div>
            </div>
          </>
        )}
        {hasPrev && (
          <form action={restorePrevious}>
            <button className="text-xs text-slate-500 underline">↩ Мурунку (тест) номерге кайтуу</button>
          </form>
        )}
      </section>
    </div>
  );
}
