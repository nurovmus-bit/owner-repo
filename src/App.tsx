import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Bot,
  Inbox,
  Layers,
  Menu,
  MessageSquarePlus,
  Webhook,
  X,
} from 'lucide-react';
import type { ChatConversation, KnowledgeBase, ProductionOrder } from './types.ts';
import { UI_COPY } from './i18n.ts';
import type { UiLang } from './i18n.ts';
import { PanurtexLogo } from './components/PanurtexLogo.tsx';
import { InboxView } from './components/InboxView.tsx';
import { ProductionView } from './components/ProductionView.tsx';
import { SimulatorView } from './components/SimulatorView.tsx';
import { KnowledgeView } from './components/KnowledgeView.tsx';
import { IntegrationView } from './components/IntegrationView.tsx';

type WorkspaceTab = 'inbox' | 'production' | 'simulator' | 'knowledge' | 'integration';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('inbox');
  const [lang, setLang] = useState<UiLang>('ru');
  const [chats, setChats] = useState<ChatConversation[]>([]);
  const [orders, setOrders] = useState<ProductionOrder[]>([]);
  const [knowledge, setKnowledge] = useState<KnowledgeBase | null>(null);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [simChatId, setSimChatId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const t = UI_COPY[lang];

  const loadInitialData = useCallback(async () => {
    try {
      const [chatsRes, ordersRes, kbRes] = await Promise.all([
        fetch('/api/chats'),
        fetch('/api/orders'),
        fetch('/api/knowledge'),
      ]);
      if (chatsRes.ok) {
        const chatsJson = await chatsRes.json();
        const list: ChatConversation[] = chatsJson.chats ?? [];
        setChats(list);
        if (list.length > 0) {
          setSelectedChatId((prev) => prev ?? list[0].id);
        }
      }
      if (ordersRes.ok) {
        const ordersJson = await ordersRes.json();
        setOrders(ordersJson.orders ?? []);
      }
      if (kbRes.ok) {
        const kbJson = await kbRes.json();
        setKnowledge(kbJson.knowledge ?? null);
      }
    } catch (err) {
      console.error('Failed to load initial data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    const evtSource = new EventSource('/api/events');
    evtSource.addEventListener('chats', (event) => {
      try {
        const updatedList = JSON.parse(event.data) as ChatConversation[];
        if (Array.isArray(updatedList)) setChats(updatedList);
      } catch {
        // Ignore
      }
    });
    evtSource.addEventListener('orders', (event) => {
      try {
        const updatedOrders = JSON.parse(event.data) as ProductionOrder[];
        if (Array.isArray(updatedOrders)) setOrders(updatedOrders);
      } catch {
        // Ignore
      }
    });
    evtSource.addEventListener('knowledge', (event) => {
      try {
        const updatedKb = JSON.parse(event.data) as KnowledgeBase;
        if (updatedKb?.services) setKnowledge(updatedKb);
      } catch {
        // Ignore
      }
    });
    return () => evtSource.close();
  }, []);

  const handleChatUpdated = useCallback((updated: ChatConversation) => {
    setChats((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      const next = exists
        ? prev.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...prev];
      const tempWeight = { hot: 3, warm: 2, cold: 1 };
      return [...next].sort((a, b) => {
        if (a.status === 'open' && b.status !== 'open') return -1;
        if (a.status !== 'open' && b.status === 'open') return 1;
        if (a.needsManager && !b.needsManager) return -1;
        if (!a.needsManager && b.needsManager) return 1;
        const diff = tempWeight[b.leadTemp] - tempWeight[a.leadTemp];
        if (diff !== 0) return diff;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
    });
  }, []);

  const handleOrderUpdated = useCallback((updated: ProductionOrder) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.id === updated.id);
      return exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...prev];
    });
  }, []);

  const createSimulatorChat = useCallback(async (): Promise<ChatConversation | null> => {
    try {
      const resp = await fetch('/api/chats/new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: `Клиент (Тест #${Math.floor(10 + Math.random() * 89)})`,
          channel: 'simulator',
        }),
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const created: ChatConversation = data.chat;
      handleChatUpdated(created);
      setSimChatId(created.id);
      return created;
    } catch {
      return null;
    }
  }, [handleChatUpdated]);

  const simChat = useMemo(
    () => chats.find((c) => c.id === simChatId) ?? null,
    [chats, simChatId]
  );

  const urgentCount = useMemo(
    () =>
      chats.filter((c) => c.status === 'open' && (c.needsManager || c.leadTemp === 'hot'))
        .length,
    [chats]
  );

  const activeOrdersCount = useMemo(
    () => orders.filter((o) => o.stage !== 'delivered').length,
    [orders]
  );

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof Inbox;
    count?: number;
  }> = [
    { id: 'inbox', label: t.navInbox, icon: Inbox, count: urgentCount },
    { id: 'production', label: t.navProduction, icon: Layers, count: activeOrdersCount },
    { id: 'simulator', label: t.navSimulator, icon: Bot },
    { id: 'knowledge', label: t.navKnowledge, icon: BookOpen },
    { id: 'integration', label: t.navIntegration, icon: Webhook },
  ];

  const currentBreadcrumb =
    activeTab === 'inbox'
      ? t.navInbox
      : activeTab === 'production'
      ? t.navProduction
      : activeTab === 'simulator'
      ? t.navSimulator
      : activeTab === 'knowledge'
      ? t.navKnowledge
      : t.navIntegration;

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-slate-50 text-slate-900">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`fixed md:static inset-y-0 left-0 z-50 w-[240px] bg-white border-r border-slate-200 flex flex-col justify-between shrink-0 transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div>
          <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
            <PanurtexLogo />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="md:hidden p-1 text-slate-500 hover:text-slate-900"
              aria-label="Закрыть меню"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-800 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0 truncate">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="font-mono-tabular text-xs font-semibold text-orange-700 shrink-0">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setLang('ru')}
              className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                lang === 'ru'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Русский
            </button>
            <button
              type="button"
              onClick={() => setLang('kg')}
              className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                lang === 'kg'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Кыргызча
            </button>
          </div>
          <div className="text-[11px] text-slate-500 leading-snug">
            <div className="font-semibold text-slate-700">Panurtex · Бишкек</div>
            <div>Мы печатаем эмоции, не вещи</div>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <header className="h-14 px-5 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Открыть меню"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 font-medium hidden sm:inline">Panurtex</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {currentBreadcrumb}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              await createSimulatorChat();
              setActiveTab('simulator');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            {t.newTestChat}
          </button>
        </header>

        {loading ? (
          <div className="flex-1 flex items-center justify-center bg-slate-50 text-sm text-slate-500">
            Загрузка рабочего пространства Panurtex...
          </div>
        ) : activeTab === 'inbox' ? (
          <InboxView
            chats={chats}
            portfolioSamples={knowledge?.portfolioSamples ?? []}
            selectedChatId={selectedChatId}
            onSelectChat={(id) => setSelectedChatId(id)}
            onChatUpdated={handleChatUpdated}
            onOpenSimulator={() => setActiveTab('simulator')}
            onOpenProduction={() => setActiveTab('production')}
            lang={lang}
          />
        ) : activeTab === 'production' ? (
          <ProductionView
            orders={orders}
            onOrderUpdated={handleOrderUpdated}
            onOpenChat={(chatId) => {
              setSelectedChatId(chatId);
              setActiveTab('inbox');
            }}
            lang={lang}
          />
        ) : activeTab === 'simulator' ? (
          <SimulatorView
            simChat={simChat}
            onCreateSimChat={createSimulatorChat}
            onChatUpdated={handleChatUpdated}
            onOpenInInbox={(chatId) => {
              setSelectedChatId(chatId);
              setActiveTab('inbox');
            }}
            lang={lang}
          />
        ) : activeTab === 'knowledge' ? (
          <KnowledgeView
            knowledge={knowledge}
            onKnowledgeSaved={(kb) => setKnowledge(kb)}
            lang={lang}
          />
        ) : (
          <IntegrationView
            chats={chats}
            orders={orders}
            onChatCreated={handleChatUpdated}
            onOpenChatInInbox={(chatId) => {
              setSelectedChatId(chatId);
              setActiveTab('inbox');
            }}
            lang={lang}
          />
        )}
      </div>
    </div>
  );
}
