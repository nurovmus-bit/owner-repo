"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const put = (url: string, file: File, onPart: (p: number) => void) =>
  new Promise<void>((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.upload.onprogress = (e) => onPart(e.loaded / e.total);
    x.onload = () => (x.status < 300 ? ok() : fail(new Error("")));
    x.onerror = () => fail(new Error(""));
    x.send(file);
  });

/** Файлды браузерден түз жабык сактагычка жүктөйт, ошондуктан чоң печать файлдары да өтөт. */
export default function FileUpload({ url, order, kind, label, accept, plain }: {
  url: string; order: number; kind: "ref" | "design" | "print"; label: string; accept?: string; plain?: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState("");
  const [err, setErr] = useState("");
  const call = async (body: object) => {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order, kind, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "");
    return j;
  };
  async function upload(input: HTMLInputElement) {
    const files = [...(input.files ?? [])];
    setErr("");
    try {
      for (const [i, f] of files.entries()) {
        const show = (p: number) => setState(`Жүктөлүүдө ${files.length > 1 ? `${i + 1}/${files.length}, ` : ""}${Math.round(p * 100)}%`);
        show(0);
        const s = await call({ step: "start", name: f.name, size: f.size });
        await put(s.url, f, show);
        await call({ step: "finish", path: s.path, name: f.name });
      }
    } catch (e) {
      setErr((e instanceof Error && e.message && !(e instanceof TypeError) && e.message) || "Жүктөлгөн жок. Интернетти текшерип, кайра аракет кылыңыз.");
    }
    setState("");
    input.value = "";
    router.refresh();
  }
  return (
    <div className="min-w-0">
      <label className={`relative min-h-11 rounded-lg px-4 py-2 text-sm font-semibold inline-flex items-center justify-center cursor-pointer focus-within:outline-2 ${state ? "opacity-60" : ""} ${plain ? "border bg-white" : "bg-emerald-700 text-white"}`}>
        <span aria-live="polite">{state || label}</span>
        <input type="file" multiple accept={accept} disabled={Boolean(state)} className="absolute inset-0 opacity-0 cursor-pointer" onChange={(e) => upload(e.currentTarget)} />
      </label>
      {err && <p role="alert" className="mt-1 text-sm text-red-700">{err}</p>}
    </div>
  );
}
