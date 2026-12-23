import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Panurtex · WhatsApp AI-менеджер",
  description: "WhatsApp кардарларына AI жооп берет, менеджерлер көзөмөлдөйт",
};

const nav = [
  { href: "/", label: "💬 Диалогдор" },
  { href: "/test", label: "🧪 Тест-чат" },
  { href: "/stats", label: "📊 Аналитика" },
  { href: "/settings", label: "⚙️ Билим базасы" },
  { href: "/notify", label: "🔔 Эскертмелер" },
  { href: "/templates", label: "📋 Шаблондор" },
  { href: "/connect", label: "🔌 WhatsApp туташтыруу" },
  { href: "/connect/onboard", label: "📱 Чыныгы номер" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ky" className="h-full">
      <body className="h-full flex bg-slate-100 text-slate-900 antialiased">
        <aside className="w-56 shrink-0 bg-emerald-900 text-emerald-50 flex flex-col">
          <div className="px-5 py-5 border-b border-emerald-800">
            <div className="text-lg font-bold">Panurtex</div>
            <div className="text-xs text-emerald-300">WhatsApp AI-менеджер</div>
          </div>
          <nav className="flex flex-col p-2 gap-1">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className="rounded-lg px-3 py-2 text-sm hover:bg-emerald-800">
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto p-4 text-xs text-emerald-300">
            Panurtex · AI-менеджер
          </div>
        </aside>
        <main className="flex-1 min-w-0 h-full overflow-hidden">{children}</main>
      </body>
    </html>
  );
}
