"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Админ панелинин каркасы. Цехтин жеке барактарында (/w/…) меню көрсөтүлбөйт. */
export default function Shell({ nav, children }: { nav: { href: string; label: string }[]; children: React.ReactNode }) {
  const path = usePathname();
  if (path === "/login") return <main className="min-h-full bg-slate-100 text-slate-900 [color-scheme:light]">{children}</main>;
  if (path.startsWith("/w/")) return <main className="min-h-full bg-slate-100 text-slate-900 [color-scheme:light]">{children}</main>;
  return (
    <div className="h-full flex flex-col md:flex-row bg-slate-100 text-slate-900 [color-scheme:light]">
      <aside className="md:w-56 shrink-0 bg-emerald-900 text-emerald-50 flex flex-col">
        <div className="hidden md:block px-5 py-5 border-b border-emerald-800">
          <div className="text-lg font-bold">Panurtex</div>
          <div className="text-xs text-emerald-300">WhatsApp AI-менеджер</div>
        </div>
        <nav className="flex md:flex-col p-2 gap-1 overflow-x-auto">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="shrink-0 rounded-lg px-3 py-2 text-sm hover:bg-emerald-800">{n.label}</Link>
          ))}
          <form method="post" action="/login/logout" className="shrink-0">
            <button className="w-full text-left rounded-lg px-3 py-2 text-sm hover:bg-emerald-800">🚪 Чыгуу</button>
          </form>
        </nav>
        <div className="hidden md:block mt-auto p-4 text-xs text-emerald-300">Panurtex · AI-менеджер</div>
      </aside>
      <main className="flex-1 min-w-0 min-h-0 overflow-hidden">{children}</main>
    </div>
  );
}
