"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function TestForm({ waId, name }: { waId: string; name: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    const msg = text;
    setText("");
    await fetch("/api/dev/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ waId, name, text: msg, wait: true }),
    });
    setBusy(false);
    router.refresh();
  }
  return (
    <form onSubmit={send} className="flex gap-2 p-3 bg-[#f0f2f5]">
      <input value={text} onChange={(e) => setText(e.target.value)} autoFocus
        placeholder="Кардардын атынан жазыңыз…" className="flex-1 rounded-full px-4 py-2 bg-white outline-none" />
      <button disabled={busy} className="rounded-full bg-emerald-600 text-white px-4 disabled:opacity-50">
        {busy ? "…" : "➤"}
      </button>
    </form>
  );
}
