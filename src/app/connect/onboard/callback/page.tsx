import { headers } from "next/headers";
import Link from "next/link";
import { finishOnboarding } from "../actions";

export const dynamic = "force-dynamic";

/** Meta барагынан (redirect) кайтканда: ?code=… → токен, WABA, номер. */
export default async function OnboardCallback({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const code = typeof sp.code === "string" ? sp.code : "";
  const host = (await headers()).get("host");
  const result = code
    ? await finishOnboarding({ code, redirectUri: `https://${host}/connect/onboard/callback` })
    : { ok: false, log: [`Meta код берген жок. ${String(sp.error_description ?? sp.error_reason ?? sp.error ?? "Терезе жабылды же бүтпөй калды.")}`] };

  return (
    <div className="h-full overflow-y-auto p-8 max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold">📱 Чыныгы номерди туташтыруу — жыйынтык</h1>
      <div className={`rounded-xl border px-4 py-3 text-sm whitespace-pre-wrap ${result.ok ? "border-emerald-300 bg-emerald-50" : "border-rose-300 bg-rose-50"}`}>
        {result.log.join("\n")}
      </div>
      <Link href="/connect" className="inline-block rounded-xl bg-emerald-600 text-white px-6 py-2">WhatsApp туташтыруу бетине</Link>
    </div>
  );
}
