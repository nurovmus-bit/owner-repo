import { sql } from "@/lib/db";
import { STATUS } from "@/components/labels";

export const dynamic = "force-dynamic";

export default async function Stats() {
  const byStatus = await sql<{ status: string; n: number }[]>`
    SELECT status, count(*)::int AS n FROM contacts GROUP BY status`;
  const total = byStatus.reduce((s, r) => s + r.n, 0);
  const count = (k: string) => byStatus.find((r) => r.status === k)?.n ?? 0;
  const [msg] = await sql<{ inbound: number; ai: number; manager: number }[]>`
    SELECT count(*) FILTER (WHERE sender = 'customer')::int AS inbound,
           count(*) FILTER (WHERE sender = 'ai')::int AS ai,
           count(*) FILTER (WHERE sender = 'manager')::int AS manager
    FROM messages WHERE created_at > now() - interval '30 days'`;
  const reasons = await sql<{ reason: string; n: number }[]>`
    SELECT lost_reason AS reason, count(*)::int AS n FROM contacts
    WHERE status = 'lost' AND lost_reason IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 10`;
  const conv = total ? Math.round((count("won") / total) * 100) : 0;
  const aiShare = msg.ai + msg.manager ? Math.round((msg.ai / (msg.ai + msg.manager)) * 100) : 0;

  const tiles = [
    { label: "Бардык кардарлар", value: total },
    { label: "Сатылды", value: count("won") },
    { label: "Конверсия", value: `${conv}%` },
    { label: "AI жооптордун үлүшү (30 күн)", value: `${aiShare}%` },
  ];
  return (
    <div className="h-full overflow-y-auto p-8 max-w-5xl space-y-8">
      <h1 className="text-2xl font-bold">Аналитика</h1>
      <div className="grid grid-cols-4 gap-4">
        {tiles.map((t) => (
          <div key={t.label} className="bg-white rounded-2xl p-5 shadow-sm">
            <div className="text-sm text-slate-500">{t.label}</div>
            <div className="text-3xl font-bold mt-1">{t.value}</div>
          </div>
        ))}
      </div>
      <div className="bg-white rounded-2xl p-6 shadow-sm">
        <h2 className="font-semibold mb-4">Воронка</h2>
        {Object.entries(STATUS).map(([k, v]) => {
          const n = count(k);
          return (
            <div key={k} className="flex items-center gap-3 mb-2">
              <div className="w-36 text-sm">{v.label}</div>
              <div className="flex-1 bg-slate-100 rounded-full h-6 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
              </div>
              <div className="w-10 text-right text-sm font-medium">{n}</div>
            </div>
          );
        })}
      </div>
      <div className="bg-white rounded-2xl p-6 shadow-sm">
        <h2 className="font-semibold mb-4">Эмне үчүн сатылбай калды</h2>
        {reasons.length === 0 ? <div className="text-sm text-slate-400">Азырынча маалымат жок</div> :
          <ul className="text-sm space-y-1">{reasons.map((r) => <li key={r.reason}>{r.reason} — <b>{r.n}</b></li>)}</ul>}
      </div>
    </div>
  );
}
