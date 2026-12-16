import { headers } from "next/headers";
import { getWaConfig, graph } from "@/lib/whatsapp";
import { saveWaSettings, sendTest } from "./actions";

export const dynamic = "force-dynamic";

type PhoneInfo = {
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
  platform_type?: string;
  code_verification_status?: string;
  is_on_biz_app?: boolean;
};

function Copy({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase text-slate-400">{label}</div>
      <code className="block mt-1 rounded-lg bg-slate-100 px-3 py-2 text-sm select-all break-all">{value}</code>
    </div>
  );
}

export default async function Connect({ searchParams }: PageProps<"/connect">) {
  const msg = (await searchParams).msg;
  const host = (await headers()).get("host");
  const webhookUrl = `https://${host}/api/whatsapp/webhook`;
  const cfg = await getWaConfig();

  let phone: PhoneInfo | null = null;
  let phoneError: string | null = null;
  if (cfg.token && cfg.phoneNumberId) {
    try {
      phone = await graph(
        `${cfg.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,platform_type,code_verification_status,is_on_biz_app`,
        undefined,
        "GET",
      );
    } catch (e) {
      phoneError = e instanceof Error ? e.message : String(e);
    }
  }

  return (
    <div className="h-full overflow-y-auto p-8 max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">🔌 WhatsApp туташтыруу</h1>
      {msg && <div className="rounded-xl bg-white border px-4 py-3 text-sm whitespace-pre-wrap">{String(msg)}</div>}

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-3">
        <h2 className="font-semibold">Абалы</h2>
        {!cfg.token || !cfg.phoneNumberId ? (
          <div className="text-amber-700">🟡 Туташа элек: бот тест режиминде (WhatsApp&apos;ка эч нерсе жөнөтүлбөйт)</div>
        ) : phoneError ? (
          <div className="text-rose-700 text-sm break-all">🔴 Meta ката кайтарды: {phoneError}</div>
        ) : (
          <div className="text-sm space-y-1">
            <div className="text-emerald-700 font-medium">🟢 Туташкан: {phone?.display_phone_number} · {phone?.verified_name}</div>
            <div>Сапат: {phone?.quality_rating ?? "—"} · Платформа: {phone?.platform_type ?? "—"}</div>
            <div>WhatsApp Business колдонмосу менен бирге (coexistence): {phone?.is_on_biz_app ? "✅ ооба" : "жок"}</div>
          </div>
        )}
      </section>

      <section className="bg-white rounded-2xl p-6 shadow-sm space-y-3">
        <h2 className="font-semibold">1. Meta&apos;га коюлуучу маалымат (Webhook)</h2>
        <p className="text-sm text-slate-500">Meta App → WhatsApp → Configuration → Webhook → Edit бөлүмүнө көчүрүңүз.</p>
        <Copy label="Callback URL" value={webhookUrl} />
        <Copy label="Verify token" value={process.env.WA_VERIFY_TOKEN ?? "(WA_VERIFY_TOKEN коюлган эмес)"} />
        <p className="text-sm text-slate-500">
          Андан кийин Webhook fields: <b>messages</b> (жана coexistence үчүн <b>smb_message_echoes</b>) → Subscribe.
        </p>
      </section>

      <section className="bg-white rounded-2xl p-6 shadow-sm">
        <h2 className="font-semibold mb-3">2. Meta&apos;дан алынган маалымат</h2>
        <form action={saveWaSettings} className="grid gap-3">
          <label className="text-sm">Phone number ID
            <input name="phone_number_id" defaultValue={cfg.phoneNumberId} required inputMode="numeric" autoComplete="off" placeholder="мисалы 1567861599734603" className="mt-1 w-full border rounded-lg px-3 py-2" />
          </label>
          <label className="text-sm">WhatsApp Business Account ID (WABA ID)
            <input name="waba_id" defaultValue={cfg.wabaId} inputMode="numeric" autoComplete="off" placeholder="бош калтырса болот" className="mt-1 w-full border rounded-lg px-3 py-2" />
          </label>
          <label className="text-sm">Access token {cfg.token && <span className="text-emerald-700">(сакталган ✓ — алмаштыруу үчүн гана жазыңыз)</span>}
            <input name="access_token" type="password" autoComplete="off" className="mt-1 w-full border rounded-lg px-3 py-2" />
          </label>
          <label className="text-sm">App secret {cfg.appSecret && <span className="text-emerald-700">(сакталган ✓)</span>}
            <input name="app_secret" type="password" autoComplete="off" className="mt-1 w-full border rounded-lg px-3 py-2" />
          </label>
          <button className="justify-self-start rounded-xl bg-emerald-600 text-white px-6 py-2">Сактоо жана текшерүү</button>
        </form>
      </section>

      <section className="bg-white rounded-2xl p-6 shadow-sm">
        <h2 className="font-semibold mb-3">3. Тест билдирүү</h2>
        <form action={sendTest} className="flex flex-wrap gap-2 items-center">
          <input name="to" placeholder="996XXXXXXXXX" className="border rounded-lg px-3 py-2" />
          <button name="mode" value="template" className="rounded-lg border px-4 py-2 hover:bg-slate-50">hello_world шаблону</button>
          <button name="mode" value="text" className="rounded-lg border px-4 py-2 hover:bg-slate-50">Жөнөкөй текст</button>
        </form>
        <p className="text-xs text-slate-500 mt-2">
          Жөнөкөй текст кардар акыркы 24 саатта өзү жазган болсо гана жетет. Андан тышкары шаблон керек.
        </p>
      </section>
    </div>
  );
}
