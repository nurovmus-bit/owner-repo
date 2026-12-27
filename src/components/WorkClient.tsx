"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Цехтин барагы үчүн: жаңы иш алынмайынча үн менен чакырат жана формаларды баракты кайра жүктөбөй жөнөтөт
 * (болбосо браузер ар бир басуудан кийин үндү өчүрүп салат). JS жок болсо формалар мурункудай эле иштейт.
 */
export default function WorkClient({ waiting, open }: { waiting: number[]; open: boolean }) {
  const router = useRouter();
  const ctx = useRef<AudioContext | null>(null);
  const [on, setOn] = useState(false);
  const [err, setErr] = useState("");
  const key = open ? waiting.join() : "";

  function beep() {
    const c = ctx.current;
    if (!c) return;
    void c.resume();
    for (let i = 0; i < 6; i++) {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.28;
      o.type = "square";
      o.frequency.value = i % 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.6, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + 0.25);
    }
    navigator.vibrate?.([300, 100, 300]);
  }

  useEffect(() => {
    if (!on || !key) return;
    beep();
    const t = setInterval(beep, 20_000);
    return () => clearInterval(t);
  }, [on, key]);

  // Экран өчсө, үн да токтойт — ошондуктан үн күйүп турганда экранды өчүрбөйбүз
  useEffect(() => {
    if (!on) return;
    let lock: WakeLockSentinel | undefined;
    const get = async () => {
      if (document.visibilityState !== "visible") return;
      try { lock = await navigator.wakeLock?.request("screen"); } catch { /* колдоо жок же батарея аз */ }
    };
    void get();
    document.addEventListener("visibilitychange", get);
    return () => { document.removeEventListener("visibilitychange", get); void lock?.release(); };
  }, [on]);

  useEffect(() => {
    let busy = false;
    const submit = async (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if (!form.action.endsWith("/act")) return;
      e.preventDefault();
      if (busy) return;
      busy = true;
      setErr("");
      try {
        const res = await fetch(form.action, { method: "POST", body: new FormData(form, e.submitter) });
        if (!res.ok) throw new Error(String(res.status));
        const u = new URL(res.url);
        form.reset();
        router.replace(u.pathname + u.search);
        router.refresh();
      } catch {
        setErr("Жөнөтүлгөн жок. Интернетти текшерип, кайра басыңыз.");
      } finally {
        busy = false;
      }
    };
    document.addEventListener("submit", submit);
    return () => document.removeEventListener("submit", submit);
  }, [router]);

  return (
    <>
      <button type="button" aria-pressed={on}
        onClick={() => {
          if (on) return setOn(false);
          ctx.current ??= new AudioContext();
          beep();
          setOn(true);
        }}
        className={`w-full min-h-12 rounded-xl font-semibold px-4 ${on ? "bg-white border" : "bg-amber-300 text-slate-900"}`}>
        {on ? "Үн күйүк. Өчүрүү" : "Жаңы иштин үнүн күйгүзүү"}
      </button>
      {err && <p role="alert" className="rounded-lg bg-red-100 text-red-800 px-3 py-2">{err}</p>}
    </>
  );
}
