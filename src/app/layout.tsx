import type { Metadata } from "next";
import Shell from "@/components/Shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Panurtex · WhatsApp AI-менеджер",
  description: "WhatsApp кардарларына AI жооп берет, менеджерлер көзөмөлдөйт",
};

const nav = [
  { href: "/", label: "💬 Диалогдор" },
  { href: "/orders", label: "📦 Заказдар" },
  { href: "/staff", label: "👷 Кызматкерлер" },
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
      <body className="h-full bg-slate-100 text-slate-900 antialiased">
        <Shell nav={nav}>{children}</Shell>
      </body>
    </html>
  );
}
