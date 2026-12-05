import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  X,
} from 'lucide-react';
import type { ProductionOrder, ProductionStage } from '../types.ts';
import { UI_COPY, channelLabel, formatSom } from '../i18n.ts';
import type { UiLang } from '../i18n.ts';

interface ProductionViewProps {
  orders: ProductionOrder[];
  onOrderUpdated: (order: ProductionOrder) => void;
  onOpenChat: (chatId: string) => void;
  lang: UiLang;
}

const STAGE_ORDER: ProductionStage[] = ['mockup', 'printing', 'ready', 'delivered'];

export function ProductionView({
  orders,
  onOrderUpdated,
  onOpenChat,
  lang,
}: ProductionViewProps) {
  const t = UI_COPY[lang];
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [newOrder, setNewOrder] = useState({
    customerName: '',
    phone: '+996 ',
    service: 'DTF-печать на футболках',
    quantity: '50 шт.',
    deadline: 'Через 2 дня',
    amountSom: '12500',
    mockupFile: 'logo_client.cdr',
    notes: '',
  });
  const [creating, setCreating] = useState(false);

  const stageMeta: Record<ProductionStage, { title: string; accent: string }> = {
    mockup: { title: t.stageMockup, accent: 'text-amber-700' },
    printing: { title: t.stagePrinting, accent: 'text-slate-900' },
    ready: { title: t.stageReady, accent: 'text-emerald-700' },
    delivered: { title: t.stageDelivered, accent: 'text-slate-500' },
  };

  const summary = useMemo(() => {
    const active = orders.filter((o) => o.stage !== 'delivered');
    const activeTotal = active.reduce((s, o) => s + (o.amountSom || 0), 0);
    const readyCount = orders.filter((o) => o.stage === 'ready').length;
    return {
      activeCount: active.length,
      readyCount,
      activeTotal,
    };
  }, [orders]);

  async function moveStage(order: ProductionOrder, nextStage: ProductionStage) {
    setBusyOrderId(order.id);
    try {
      const resp = await fetch(`/api/orders/${order.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: nextStage }),
      });
      if (resp.ok) {
        const data = await resp.json();
        onOrderUpdated(data.order);
      }
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleNotifyReady(order: ProductionOrder) {
    setBusyOrderId(order.id);
    try {
      const resp = await fetch(`/api/orders/${order.id}/notify-ready`, {
        method: 'POST',
      });
      if (resp.ok) {
        const data = await resp.json();
        onOrderUpdated(data.order);
        setToast(
          `Уведомление о готовности отправлено клиенту ${order.customerName} (${order.orderNumber})`
        );
        setTimeout(() => setToast(null), 4000);
      }
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleCreateManualOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!newOrder.customerName.trim() || creating) return;
    setCreating(true);
    try {
      const resp = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...newOrder,
          amountSom: Number(newOrder.amountSom.replace(/[^\d]/g, '')) || 0,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        onOrderUpdated(data.order);
        setShowAddForm(false);
        setNewOrder({
          customerName: '',
          phone: '+996 ',
          service: 'DTF-печать на футболках',
          quantity: '50 шт.',
          deadline: 'Через 2 дня',
          amountSom: '12500',
          mockupFile: 'logo_client.cdr',
          notes: '',
        });
      }
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
      <div className="max-w-[1440px] mx-auto space-y-5">
        {/* Header & Workshop Metrics */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">{t.prodTitle}</h1>
            <p className="text-sm text-slate-600 mt-1">{t.prodSubtitle}</p>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-4 text-xs text-slate-600">
              <span>
                В цеху:{' '}
                <strong className="font-mono-tabular text-slate-900">
                  {summary.activeCount}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Готовы к выдаче:{' '}
                <strong className="font-mono-tabular text-emerald-700">
                  {summary.readyCount}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Сумма в работе:{' '}
                <strong className="font-mono-tabular text-slate-900">
                  {formatSom(summary.activeTotal)}
                </strong>
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.addOrder}
            </button>
          </div>
        </div>

        {toast && (
          <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              {toast}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-emerald-800 font-semibold"
            >
              OK
            </button>
          </div>
        )}

        {/* Inline Add Order Form */}
        {showAddForm && (
          <form
            onSubmit={handleCreateManualOrder}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Новый заказ напрямую в цех</h2>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                placeholder="Клиент или компания"
                value={newOrder.customerName}
                onChange={(e) => setNewOrder({ ...newOrder, customerName: e.target.value })}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <input
                type="text"
                placeholder="Телефон"
                value={newOrder.phone}
                onChange={(e) => setNewOrder({ ...newOrder, phone: e.target.value })}
                className="px-3 py-2 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <input
                type="text"
                placeholder="Услуга (DTF / Вышивка / Флаги)"
                value={newOrder.service}
                onChange={(e) => setNewOrder({ ...newOrder, service: e.target.value })}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <input
                type="text"
                placeholder="Тираж (напр. 50 шт.)"
                value={newOrder.quantity}
                onChange={(e) => setNewOrder({ ...newOrder, quantity: e.target.value })}
                className="px-3 py-2 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <input
                type="text"
                placeholder="Срок сдачи"
                value={newOrder.deadline}
                onChange={(e) => setNewOrder({ ...newOrder, deadline: e.target.value })}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <input
                type="text"
                inputMode="numeric"
                placeholder="Сумма в сомах"
                value={newOrder.amountSom}
                onChange={(e) => setNewOrder({ ...newOrder, amountSom: e.target.value })}
                className="px-3 py-2 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <input
                type="text"
                placeholder="Файл макета"
                value={newOrder.mockupFile}
                onChange={(e) => setNewOrder({ ...newOrder, mockupFile: e.target.value })}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <input
                type="text"
                placeholder="Комментарий для цеха"
                value={newOrder.notes}
                onChange={(e) => setNewOrder({ ...newOrder, notes: e.target.value })}
                className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-600"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
              >
                {creating ? 'Создание...' : 'Создать карточку'}
              </button>
            </div>
          </form>
        )}

        {/* 4-Column Workshop Kanban Board */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {STAGE_ORDER.map((stageKey, stageIdx) => {
            const stageOrders = orders.filter((o) => o.stage === stageKey);
            return (
              <div
                key={stageKey}
                className="bg-slate-100/70 border border-slate-200 rounded-xl p-3 space-y-3"
              >
                <div className="px-1 flex items-center justify-between">
                  <h2 className={`text-xs font-bold ${stageMeta[stageKey].accent}`}>
                    {stageMeta[stageKey].title}
                  </h2>
                  <span className="font-mono-tabular text-xs font-semibold text-slate-500">
                    {stageOrders.length}
                  </span>
                </div>

                {stageOrders.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    Нет заказов на этом этапе
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {stageOrders.map((order) => {
                      const isBusy = busyOrderId === order.id;
                      return (
                        <article
                          key={order.id}
                          className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                <span className="font-mono-tabular font-semibold text-slate-700">
                                  {order.orderNumber}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{channelLabel(order.channel)}</span>
                              </div>
                              <h3 className="text-sm font-bold text-slate-900 truncate mt-0.5">
                                {order.customerName}
                              </h3>
                            </div>
                            {order.amountSom > 0 && (
                              <span className="font-mono-tabular text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                                {formatSom(order.amountSom)}
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-slate-700 space-y-1">
                            <div className="font-medium text-slate-900">{order.service}</div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500">
                              <span className="font-mono-tabular">{order.quantity}</span>
                              <span aria-hidden="true">·</span>
                              <span>Срок: {order.deadline}</span>
                            </div>
                            {order.mockupFile && (
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-600 pt-0.5">
                                <FileText className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                <span className="truncate">{order.mockupFile}</span>
                              </div>
                            )}
                            {order.notes && (
                              <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
                                {order.notes}
                              </p>
                            )}
                          </div>

                          {/* Notify Client Ready CTA */}
                          {(stageKey === 'printing' || stageKey === 'ready') && (
                            <div className="pt-1">
                              {order.notifiedReady ? (
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {t.notifiedReadyLabel}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleNotifyReady(order)}
                                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors disabled:opacity-60"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Bell className="w-3.5 h-3.5" />
                                  )}
                                  {t.notifyReady}
                                </button>
                              )}
                            </div>
                          )}

                          {/* Stage Navigation & Linked Chat */}
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1">
                              {stageIdx > 0 && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => moveStage(order, STAGE_ORDER[stageIdx - 1])}
                                  title="На предыдущий этап"
                                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                                >
                                  <ArrowLeft className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {stageIdx < STAGE_ORDER.length - 1 && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => moveStage(order, STAGE_ORDER[stageIdx + 1])}
                                  title="На следующий этап"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
                                >
                                  <span>Далее</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              )}
                            </div>

                            {order.chatId && (
                              <button
                                type="button"
                                onClick={() => onOpenChat(order.chatId!)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-800"
                              >
                                Чат
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
