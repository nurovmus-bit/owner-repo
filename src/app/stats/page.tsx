import { sql } from "@/lib/db";
import { STATUS } from "@/components/labels";
import { ensurePrintLink } from "@/lib/orders";
import { ensureSync, methodLabel } from "@/lib/sync";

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
  await Promise.all([ensurePrintLink(), ensureSync()]).catch(() => undefined);
  const use = await sql<{ month: string; method: string | null; film: number; paper: number; fabric: number; waste: number }[]>`
    SELECT to_char(date_trunc('month', u.created_at AT TIME ZONE 'Asia/Bishkek'), 'YYYY-MM') AS month, o.method,
      COALESCE(sum(u.film), 0)::float8 AS film, COALESCE(sum(u.paper), 0)::float8 AS paper,
      COALESCE(sum(u.fabric), 0)::float8 AS fabric, COALESCE(sum(u.waste), 0)::float8 AS waste
    FROM material_use u JOIN orders o ON o.id = u.order_id
    WHERE u.created_at > now() - interval '6 months' GROUP BY 1, 2 ORDER BY 1 DESC, 2`.catch(() => []);
  const mt = (n: number) => (n ? `${Math.round(n * 100) / 100} м` : "—");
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
        <h2 className="font-semibold mb-1">Кеткен материал</h2>
        <p className="text-xs text-slate-500 mb-4">Печатник жана каландрчы жазган сарп, маалымат үчүн гана (Тамгага кетпейт).</p>
        {use.length === 0 ? <div className="text-sm text-slate-400">Азырынча маалымат жок</div> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-slate-500"><th className="py-1">Ай</th><th>Иштин түрү</th><th>DTF пленка</th><th>Кагаз</th><th>Кездеме</th><th>Брак</th></tr></thead>
            <tbody>{use.map((r) => (
              <tr key={`${r.month}-${r.method}`} className="border-t"><td className="py-1">{r.month.slice(5)}.{r.month.slice(0, 4)}</td><td>{methodLabel(r.method) || "—"}</td>
                <td>{mt(r.film)}</td><td>{mt(r.paper)}</td><td>{mt(r.fabric)}</td><td>{mt(r.waste)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
      <div className="bg-white rounded-2xl p-6 shadow-sm">
        <h2 className="font-semibold mb-4">Эмне үчүн сатылбай калды</h2>
        {reasons.length === 0 ? <div className="text-sm text-slate-400">Азырынча маалымат жок</div> :
          <ul className="text-sm space-y-1">{reasons.map((r) => <li key={r.reason}>{r.reason} — <b>{r.n}</b></li>)}</ul>}
      </div>
    </div>
  );
}
