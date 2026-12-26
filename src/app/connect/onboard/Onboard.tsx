"use client";

import { useEffect, useRef, useState } from "react";
import { finishOnboarding, type OnboardResult } from "./actions";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    FB?: any;
    fbAsyncInit?: () => void;
  }
}

/** Meta Embedded Signup: бар WhatsApp Business колдонмосундагы номерди Cloud API'га кошуу (coexistence). */
export default function Onboard({ appId, configId }: { appId: string; configId: string }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string[]>([]);
  const [result, setResult] = useState<OnboardResult | null>(null);
  const info = useRef<{ wabaId?: string; phoneNumberId?: string; raw?: string; event?: string }>({});

  useEffect(() => {
    window.fbAsyncInit = () => {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version: "v24.0" });
      setReady(true);
    };
    if (window.FB) window.fbAsyncInit();
    else if (!document.getElementById("facebook-jssdk")) {
      const s = document.createElement("script");
      s.id = "facebook-jssdk";
      s.src = "https://connect.facebook.net/en_US/sdk.js";
      s.async = true;
      s.crossOrigin = "anonymous";
      document.body.appendChild(s);
    }

    const onMessage = (ev: MessageEvent) => {
      if (!/^https:\/\/([a-z]+\.)?facebook\.com$/.test(ev.origin)) return;
      try {
        const d = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data;
        if (d?.type !== "WA_EMBEDDED_SIGNUP") return;
        info.current = {
          wabaId: d.data?.waba_id,
          phoneNumberId: d.data?.phone_number_id,
          event: d.event,
          raw: JSON.stringify(d),
        };
        setStatus((s) => [...s, `Meta: ${d.event}${d.data?.current_step ? ` (${d.data.current_step})` : ""}`]);
      } catch {
        /* башка билдирүүлөр */
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [appId]);

  const start = () => {
    setResult(null);
    setStatus(["Meta терезеси ачылууда…"]);
    if (!window.FB) {
      setStatus(["❌ Facebook SDK жүктөлгөн жок (браузердин кеңейтүүсү же жарнама бөгөттөгүч тосуп жатышы мүмкүн)."]);
      return;
    }
    // FB SDK каталарды console'го гана жазат — аларды убактылуу кармап, баракка чыгарабыз.
    const origErr = console.error;
    const origWarn = console.warn;
    const grab = (...args: unknown[]) => {
      const text = args.map((a) => (typeof a === "string" ? a : a instanceof Error ? a.message : JSON.stringify(a))).join(" ");
      setStatus((s) => [...s, `⚠️ ${text.slice(0, 300)}`]);
    };
    console.error = (...a: unknown[]) => { grab(...a); origErr(...a); };
    console.warn = (...a: unknown[]) => { grab(...a); origWarn(...a); };
    setTimeout(() => { console.error = origErr; console.warn = origWarn; }, 15000);
    try {
    window.FB.login(
      (resp: any) => {
        const code = resp?.authResponse?.code;
        if (!code) {
          setStatus((s) => [...s, "Терезе жабылды, бүтпөй калды."]);
          return;
        }
        setBusy(true);
        finishOnboarding({ code, ...info.current })
          .then(setResult)
          .finally(() => setBusy(false));
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      },
    );
    } catch (e) {
      setStatus((s) => [...s, `❌ ${e instanceof Error ? e.message : String(e)}`]);
    }
  };

  return (
    <div className="space-y-3">
      <button
        onClick={start}
        disabled={!ready || busy}
        className="rounded-xl bg-[#1877f2] text-white px-6 py-3 font-medium disabled:opacity-50"
      >
        {busy ? "Туташууда…" : ready ? "📱 WhatsApp Business номерин туташтыруу" : "Жүктөлүүдө…"}
      </button>
      {status.length > 0 && <div className="text-sm text-slate-700 whitespace-pre-wrap break-words">{status.join("\n")}</div>}
      {result && (
        <div className={`rounded-xl border px-4 py-3 text-sm whitespace-pre-wrap ${result.ok ? "border-emerald-300 bg-emerald-50" : "border-rose-300 bg-rose-50"}`}>
          {result.log.join("\n")}
        </div>
      )}
    </div>
  );
}
