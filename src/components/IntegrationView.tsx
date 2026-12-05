import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  FileBarChart2,
  Loader2,
  Send,
  Webhook,
} from 'lucide-react';
import type {
  ChatChannel,
  ChatConversation,
  ExecutiveDigest,
  IntegrationStatus,
  ProductionOrder,
} from '../types.ts';
import { UI_COPY, formatSom, formatTime } from '../i18n.ts';
import type { UiLang } from '../i18n.ts';

interface IntegrationViewProps {
  chats: ChatConversation[];
  orders: ProductionOrder[];
  onChatCreated: (chat: ChatConversation) => void;
  onOpenChatInInbox: (chatId: string) => void;
  lang: UiLang;
}

export function IntegrationView({
  chats,
  orders,
  onChatCreated,
  onOpenChatInInbox,
  lang,
}: IntegrationViewProps) {
  const t = UI_COPY[lang];
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testChannel, setTestChannel] = useState<'whatsapp' | 'instagram' | 'telegram'>('whatsapp');
  const [testText, setTestText] = useState(
    'Саламатсыздарбы! Биздин компанияга 120 футболкага логотип DTF менен бастырсак канча болот? Үлгү сүрөт барбы?'
  );
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [testResult, setTestResult] = useState<{
    chatId: string;
    message: string;
  } | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const [digest, setDigest] = useState<ExecutiveDigest | null>(null);
  const [loadingDigest, setLoadingDigest] = useState(false);
  const [digestError, setDigestError] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';

  const webhookEndpoints = [
    {
      id: 'whatsapp',
      label: 'Meta WhatsApp Cloud API',
      url: `${origin}/api/webhook/whatsapp`,
      ready: Boolean(status?.whatsappAccessTokenConfigured && status?.whatsappPhoneIdConfigured),
    },
    {
      id: 'instagram',
      label: 'Meta Instagram Direct Messaging',
      url: `${origin}/api/webhook/instagram`,
      ready: Boolean(status?.instagramAccessTokenConfigured),
    },
    {
      id: 'telegram',
      label: 'Telegram Bot API Webhook',
      url: `${origin}/api/webhook/telegram`,
      ready: Boolean(status?.telegramBotTokenConfigured),
    },
  ];

  useEffect(() => {
    fetch('/api/integration/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.status) setStatus(d.status);
      })
      .catch(() => {});
  }, []);

  const stats = useMemo(() => {
    const totalChats = chats.length;
    const hotOpen = chats.filter((c) => c.leadTemp === 'hot' && c.status === 'open').length;
    const needsManagerCount = chats.filter(
      (c) => c.needsManager && c.status === 'open'
    ).length;
    const followUpCount = chats.filter(
      (c) => c.followUpNeeded && c.status === 'open'
    ).length;
    const wonChats = chats.filter((c) => c.status === 'won');
    const wonRevenue =
      wonChats.reduce((sum, c) => sum + (c.dealAmountSom || 0), 0) +
      orders
        .filter((o) => !o.chatId)
        .reduce((sum, o) => sum + (o.amountSom || 0), 0);

    const responseTimes: number[] = [];
    for (const c of chats) {
      for (const m of c.messages) {
        if (m.sender === 'ai' && typeof m.responseTimeMs === 'number') {
          responseTimes.push(m.responseTimeMs);
        }
      }
    }
    const avgResponseSec =
      responseTimes.length > 0
        ? (
            responseTimes.reduce((a, b) => a + b, 0) /
            responseTimes.length /
            1000
          ).toFixed(1)
        : '—';

    // Service demand breakdown
    const serviceBuckets: Record<string, number> = {
      'DTF-печать': 0,
      'Машинная вышивка': 0,
      'Флаги и баннеры': 0,
      Сублимация: 0,
      'Другое / Корпоратив': 0,
    };
    for (const c of chats) {
      const s = c.orderDetails.service.toLowerCase();
      if (s.includes('dtf')) serviceBuckets['DTF-печать']++;
      else if (s.includes('вышив')) serviceBuckets['Машинная вышивка']++;
      else if (s.includes('флаг') || s.includes('баннер')) serviceBuckets['Флаги и баннеры']++;
      else if (s.includes('сублим')) serviceBuckets['Сублимация']++;
      else serviceBuckets['Другое / Корпоратив']++;
    }

    // Channel breakdown
    const channelBuckets: Record<ChatChannel, number> = {
      whatsapp: 0,
      instagram: 0,
      telegram: 0,
      simulator: 0,
    };
    for (const c of chats) {
      channelBuckets[c.channel] = (channelBuckets[c.channel] || 0) + 1;
    }

    return {
      totalChats,
      hotOpen,
      needsManagerCount,
      followUpCount,
      wonCount: wonChats.length,
      wonRevenue,
      avgResponseSec,
      serviceBuckets: Object.entries(serviceBuckets).sort((a, b) => b[1] - a[1]),
      channelBuckets,
    };
  }, [chats, orders]);

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Optional
    }
  }

  async function handleGenerateDigest() {
    if (loadingDigest) return;
    setLoadingDigest(true);
    setDigestError(null);
    try {
      const resp = await fetch('/api/analytics/digest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Не удалось сформировать сводку');
      setDigest(data.digest);
    } catch (err) {
      setDigestError(err instanceof Error ? err.message : 'Ошибка сводки');
    } finally {
      setLoadingDigest(false);
    }
  }

  async function handleTestWebhook() {
    if (testingWebhook) return;
    setTestingWebhook(true);
    setTestError(null);
    setTestResult(null);
    try {
      const resp = await fetch('/api/integration/test-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: testChannel, text: testText }),
      });
      const data = await resp.json();
      if (data.chat) onChatCreated(data.chat);
      if (!resp.ok) throw new Error(data.error || 'Ошибка тестового вебхука');
      setTestResult({
        chatId: data.chat.id,
        message: `Входящее сообщение (${testChannel}) обработано, AI ответил и обновил Общий inbox.`,
      });
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Ошибка теста');
    } finally {
      setTestingWebhook(false);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">{t.intTitle}</h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">{t.intSubtitle}</p>
        </div>

        {/* Real Metrics Strip Computed Strictly from DB */}
        <div className="grid grid-cols-2 lg:grid-cols-6 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">Всего диалогов</div>
            <div className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
              {stats.totalChats}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Горячих в работе</div>
            <div className="mt-1 text-2xl font-bold font-mono-tabular text-orange-700">
              {stats.hotOpen}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Ждут менеджера</div>
            <div className="mt-1 text-2xl font-bold font-mono-tabular text-red-700">
              {stats.needsManagerCount}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Нужен Follow-up</div>
            <div className="mt-1 text-2xl font-bold font-mono-tabular text-amber-700">
              {stats.followUpCount}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Средний ответ AI</div>
            <div className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-700">
              {stats.avgResponseSec}s
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Оборот заказов</div>
            <div className="mt-1 text-lg font-bold font-mono-tabular text-slate-900">
              {formatSom(stats.wonRevenue)}
            </div>
          </div>
        </div>

        {/* Executive AI Daily Digest + Service/Channel Demand */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FileBarChart2 className="w-4 h-4 text-emerald-700" />
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Сводка дня для директора (AI)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Анализ всех чатов, ночных заявок и загруженности цеха за сегодня
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loadingDigest}
                  onClick={handleGenerateDigest}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {loadingDigest && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {digest ? 'Обновить сводку' : 'Сформировать сводку'}
                </button>
              </div>

              {digestError && (
                <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-800 rounded-lg">
                  {digestError}
                </div>
              )}

              {digest ? (
                <div className="space-y-4 pt-1">
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Топ услуга: <strong className="text-emerald-700">{digest.topService}</strong></span>
                      <span className="font-mono-tabular">{formatTime(digest.generatedAt)}</span>
                    </div>
                    <p className="text-xs text-slate-800 leading-relaxed">{digest.summary}</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-2">
                      <h3 className="font-semibold text-slate-900">Ключевые наблюдения</h3>
                      <ul className="space-y-1.5 text-slate-600 list-disc pl-4">
                        {digest.highlights.map((h, i) => (
                          <li key={i}>{h}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-2">
                      <h3 className="font-semibold text-slate-900">Приоритеты прямо сейчас</h3>
                      <ul className="space-y-1.5 text-slate-700 list-disc pl-4">
                        {digest.urgentActions.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  Нажмите «Сформировать сводку», чтобы получить управленческий отчёт по текущим лидам, каналам и заказам цеха на выбранном языке ({lang === 'kg' ? 'Кыргызча' : 'Русский'}).
                </div>
              )}
            </div>
          </section>

          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-bold text-slate-900">Спрос по услугам и каналам</h2>
            </div>

            <div className="space-y-2.5">
              {stats.serviceBuckets.map(([name, count]) => {
                const pct = stats.totalChats > 0 ? Math.round((count / stats.totalChats) * 100) : 0;
                return (
                  <div key={name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 font-medium">{name}</span>
                      <span className="font-mono-tabular text-slate-500">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-700 rounded-full"
                        style={{ width: `${Math.max(pct, count > 0 ? 6 : 0)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 bg-slate-50 rounded-lg">
                <div className="text-[11px] text-slate-500">WhatsApp</div>
                <div className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                  {stats.channelBuckets.whatsapp}
                </div>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg">
                <div className="text-[11px] text-slate-500">Instagram</div>
                <div className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                  {stats.channelBuckets.instagram}
                </div>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg">
                <div className="text-[11px] text-slate-500">Telegram</div>
                <div className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                  {stats.channelBuckets.telegram}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Multi-Channel Webhooks & Connection Center */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Прямое подключение каналов: WhatsApp, Instagram Direct и Telegram
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Все три вебхука уже работают на вашем сервере и складывают обращения в один Общий inbox.
                </p>
              </div>
              <Webhook className="w-5 h-5 text-emerald-700 shrink-0" />
            </div>

            <div className="space-y-3">
              {webhookEndpoints.map((ep) => (
                <div key={ep.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{ep.label}</span>
                    <span
                      className={`text-[11px] font-semibold ${
                        ep.ready ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {ep.ready ? 'Токен подключён' : 'Ожидает токен в Secrets'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-2 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg text-slate-800 truncate">
                      {ep.url}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(ep.id, ep.url)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {copiedKey === ep.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          Скопировано
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Копировать
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Live Multi-Channel Webhook Tester */}
            <div className="border-t border-slate-100 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-800">
                  Проверить приём входящего Webhook по каналу
                </h3>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['whatsapp', 'WhatsApp'],
                      ['instagram', 'Instagram'],
                      ['telegram', 'Telegram'],
                    ] as const
                  ).map(([ch, label]) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setTestChannel(ch)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                        testChannel === ch
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={2}
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600 resize-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={testingWebhook || !testText.trim()}
                  onClick={handleTestWebhook}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-50"
                >
                  {testingWebhook ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Отправить тестовый Webhook ({testChannel})
                </button>

                {testResult && (
                  <button
                    type="button"
                    onClick={() => onOpenChatInInbox(testResult.chatId)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    Открыть в Inbox
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {testResult && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 rounded-lg flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{testResult.message}</span>
                </div>
              )}
              {testError && (
                <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-800 rounded-lg">
                  {testError}
                </div>
              )}
            </div>
          </section>

          <section className="lg:col-span-5 space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">
                Серверные переменные (Settings → Secrets)
              </h2>
              <dl className="divide-y divide-slate-100 text-xs">
                {[
                  { name: 'ANTHROPIC_API_KEY', ready: status?.anthropicConfigured ?? false },
                  { name: 'GEMINI_API_KEY', ready: status?.geminiConfigured ?? false },
                  {
                    name: 'WHATSAPP_ACCESS_TOKEN',
                    ready: status?.whatsappAccessTokenConfigured ?? false,
                  },
                  {
                    name: 'WHATSAPP_PHONE_NUMBER_ID',
                    ready: status?.whatsappPhoneIdConfigured ?? false,
                  },
                  {
                    name: 'WHATSAPP_VERIFY_TOKEN',
                    ready: status?.whatsappVerifyTokenConfigured ?? false,
                  },
                  {
                    name: 'INSTAGRAM_ACCESS_TOKEN',
                    ready: status?.instagramAccessTokenConfigured ?? false,
                  },
                  {
                    name: 'TELEGRAM_BOT_TOKEN',
                    ready: status?.telegramBotTokenConfigured ?? false,
                  },
                ].map((row) => (
                  <div key={row.name} className="py-2 flex items-center justify-between gap-2">
                    <dt className="font-mono-tabular font-medium text-slate-800 truncate">
                      {row.name}
                    </dt>
                    <span
                      className={`font-semibold whitespace-nowrap ${
                        row.ready ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {row.ready ? 'Подключено' : 'Не задано'}
                    </span>
                  </div>
                ))}
              </dl>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">
                Экономия собственной платформы Panurtex
              </h2>
              <dl className="divide-y divide-slate-100 text-xs">
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-500">Внешний подрядчик</dt>
                  <dd className="font-mono-tabular text-slate-600 line-through">
                    $500 + $249/мес (1 канал)
                  </dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-500">Ваша система Panurtex AI</dt>
                  <dd className="font-mono-tabular font-bold text-emerald-700">
                    $0/мес · 3 канала + Цех + КП
                  </dd>
                </div>
              </dl>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
