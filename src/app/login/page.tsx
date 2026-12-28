import type { Metadata } from "next";

export const metadata: Metadata = { title: "Кирүү · Panurtex", robots: "noindex" };

const MSG: Record<string, string> = {
  bad: "Сыр сөз туура эмес",
  wait: "Өтө көп аракет. 15 мүнөттөн кийин кайра аракет кылыңыз",
  out: "Сиз чыктыңыз",
};

/** Админканын кирүү барагы: сыр сөз бир жолу жазылат, телефон 90 күн эстеп калат. */
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; e?: string }> }) {
  const { next = "/", e } = await searchParams;
  return (
    <div className="min-h-full flex items-center justify-center p-6 bg-slate-100">
      <form method="post" action="/login/submit" className="w-full max-w-sm bg-white rounded-2xl p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/pwa/admin-192.png" alt="" className="size-12 rounded-xl" />
          <div><h1 className="text-xl font-bold">Panurtex</h1><p className="text-sm text-slate-500">Админкага кирүү</p></div>
        </div>
        {e && MSG[e] && <p className={`rounded-lg px-3 py-2 text-sm ${e === "out" ? "bg-slate-100" : "bg-red-100 text-red-800"}`}>{MSG[e]}</p>}
        <input type="hidden" name="next" value={next} />
        <input type="text" name="username" autoComplete="username" defaultValue="admin" hidden readOnly />
        <label className="block text-sm font-medium">Сыр сөз
          <input name="password" type="password" required autoFocus autoComplete="current-password"
            className="mt-1 w-full min-h-12 rounded-lg border px-3 text-base" />
        </label>
        <button className="w-full min-h-12 rounded-xl bg-emerald-700 text-white text-base font-semibold">Кирүү</button>
        <p className="text-xs text-slate-500">Бул телефон 90 күн эстеп калат.</p>
      </form>
    </div>
  );
}
