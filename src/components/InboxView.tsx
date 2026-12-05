import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  Image as ImageIcon,
  Loader2,
  Mic,
  Paperclip,
  Phone,
  Search,
  Send,
  Square,
  UserCheck,
  Volume2,
} from 'lucide-react';
import type {
  ChatChannel,
  ChatConversation,
  LeadTemperature,
  OrderDetails,
  PortfolioSample,
} from '../types.ts';
import { UI_COPY, channelLabel, formatSom, formatTime } from '../i18n.ts';
import type { UiLang } from '../i18n.ts';
import { QuoteCalculatorModal } from './QuoteCalculatorModal.tsx';

interface InboxViewProps {
  chats: ChatConversation[];
  portfolioSamples: PortfolioSample[];
  selectedChatId: string | null;
  onSelectChat: (id: string) => void;
  onChatUpdated: (chat: ChatConversation) => void;
  onOpenSimulator: () => void;
  onOpenProduction: () => void;
  lang: UiLang;
}

type InboxFilter = 'all' | 'hot' | 'manager' | 'followup' | 'won';
type ChannelFilter = 'all' | ChatChannel;

const MANAGER_QUICK_REPLIES = [
  'Здравствуйте! Проверил ваш макет, качество отличное. Подготовил точный расчёт:',
  'Саламатсызбы! Макетиңизди карап чыктым, сапаты жакшы. Так баасын эсептеп берейин:',
  'Можем запустить в печать сегодня после согласования. Подскажите, доставка по Бишкеку нужна?',
];

export function InboxView({
  chats,
  portfolioSamples,
  selectedChatId,
  onSelectChat,
  onChatUpdated,
  onOpenSimulator,
  onOpenProduction,
  lang,
}: InboxViewProps) {
  const t = UI_COPY[lang];
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  const [search, setSearch] = useState('');
  const [managerDraft, setManagerDraft] = useState('');
  const [clientTestDraft, setClientTestDraft] = useState('');
  const [sendingManager, setSendingManager] = useState(false);
  const [sendingClient, setSendingClient] = useState(false);
  const [generatingFollowup, setGeneratingFollowup] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [showDealForm, setShowDealForm] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [showSamplePicker, setShowSamplePicker] = useState(false);
  const [dealAmountInput, setDealAmountInput] = useState('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [infoToast, setInfoToast] = useState<{ text: string; actionLabel?: string; onAction?: () => void } | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);

  const [orderForm, setOrderForm] = useState<OrderDetails>({
    service: '',
    quantity: '',
    deadline: '',
    hasMockup: false,
    estimatedSum: '',
  });
  const [orderSavedFlash, setOrderSavedFlash] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const counts = useMemo(() => {
    return {
      all: chats.length,
      hot: chats.filter((c) => c.leadTemp === 'hot' && c.status === 'open').length,
      manager: chats.filter((c) => c.needsManager && c.status === 'open').length,
      followup: chats.filter((c) => c.followUpNeeded && c.status === 'open').length,
      won: chats.filter((c) => c.status === 'won').length,
    };
  }, [chats]);

  const filteredChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats.filter((chat) => {
      if (channelFilter !== 'all' && chat.channel !== channelFilter) return false;
      if (filter === 'hot' && (chat.leadTemp !== 'hot' || chat.status !== 'open')) return false;
      if (filter === 'manager' && (!chat.needsManager || chat.status !== 'open')) return false;
      if (filter === 'followup' && (!chat.followUpNeeded || chat.status !== 'open')) return false;
      if (filter === 'won' && chat.status !== 'won') return false;
      if (!q) return true;
      const lastMsg = chat.messages[chat.messages.length - 1]?.text ?? '';
      return (
        chat.customerName.toLowerCase().includes(q) ||
        chat.phone.toLowerCase().includes(q) ||
        chat.orderDetails.service.toLowerCase().includes(q) ||
        lastMsg.toLowerCase().includes(q)
      );
    });
  }, [chats, filter, channelFilter, search]);

  const selectedChat = useMemo(
    () => chats.find((c) => c.id === selectedChatId) ?? filteredChats[0] ?? null,
    [chats, selectedChatId, filteredChats]
  );

  useEffect(() => {
    if (selectedChat) {
      setOrderForm(selectedChat.orderDetails);
      setShowDealForm(false);
      setShowSamplePicker(false);
      setDealAmountInput(selectedChat.dealAmountSom ? String(selectedChat.dealAmountSom) : '');
      setErrorBanner(null);
      if (selectedChat.unreadCount > 0) {
        fetch(`/api/chats/${selectedChat.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ unreadCount: 0 }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data?.chat) onChatUpdated(data.chat);
          })
          .catch(() => {});
      }
    }
  }, [selectedChat?.id]);

  useEffect(() => {
    if (selectedChat) {
      setOrderForm(selectedChat.orderDetails);
    }
  }, [
    selectedChat?.orderDetails.service,
    selectedChat?.orderDetails.quantity,
    selectedChat?.orderDetails.deadline,
    selectedChat?.orderDetails.estimatedSum,
    selectedChat?.orderDetails.hasMockup,
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedChat?.messages.length]);

  async function patchChat(chatId: string, body: Record<string, unknown>, busyKey: string) {
    setActionBusy(busyKey);
    setErrorBanner(null);
    try {
      const resp = await fetch(`/api/chats/${chatId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Не удалось обновить чат');
      onChatUpdated(data.chat);
      return data;
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Ошибка обновления');
      return null;
    } finally {
      setActionBusy(null);
    }
  }

  async function sendManagerPayload(payload: Record<string, unknown>) {
    if (!selectedChat || sendingManager) return;
    setSendingManager(true);
    setErrorBanner(null);
    try {
      const resp = await fetch(`/api/chats/${selectedChat.id}/manager-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ managerName: 'Менеджер Panurtex', ...payload }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Ошибка отправки');
      onChatUpdated(data.chat);
      setManagerDraft('');
      setShowSamplePicker(false);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Ошибка отправки');
    } finally {
      setSendingManager(false);
    }
  }

  async function handleSendManagerMessage(e?: React.FormEvent) {
    e?.preventDefault();
    if (!managerDraft.trim()) return;
    await sendManagerPayload({ text: managerDraft.trim() });
  }

  async function handleGenerateFollowup() {
    if (!selectedChat || generatingFollowup) return;
    setGeneratingFollowup(true);
    setErrorBanner(null);
    try {
      const resp = await fetch(`/api/chats/${selectedChat.id}/followup`, {
        method: 'POST',
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Не удалось сгенерировать follow-up');
      setManagerDraft(data.draft || '');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Ошибка AI Follow-up');
    } finally {
      setGeneratingFollowup(false);
    }
  }

  async function handleSendAsClient(payload: Record<string, unknown>) {
    if (!selectedChat || sendingClient) return;
    setSendingClient(true);
    setErrorBanner(null);
    try {
      const resp = await fetch(`/api/chats/${selectedChat.id}/customer-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (data.chat) onChatUpdated(data.chat);
      if (!resp.ok) throw new Error(data.error || 'Ошибка AI-ассистента');
      setClientTestDraft('');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Ошибка AI-ассистента');
    } finally {
      setSendingClient(false);
    }
  }

  async function handleCallClient() {
    if (!selectedChat) return;
    try {
      await navigator.clipboard?.writeText(selectedChat.phone);
    } catch {
      // Optional
    }
    setInfoToast({ text: `Контакт скопирован: ${selectedChat.phone}` });
    setTimeout(() => setInfoToast(null), 4000);
    await patchChat(
      selectedChat.id,
      { logSystemText: `Звонок клиенту на ${selectedChat.phone}` },
      'call'
    );
  }

  async function handleConfirmDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedChat) return;
    const parsedAmount = Number(dealAmountInput.replace(/[^\d]/g, '')) || 0;
    const label =
      parsedAmount > 0
        ? `Сделка закрыта («Купил») · Сумма: ${formatSom(parsedAmount)}`
        : 'Сделка закрыта («Купил»)';
    const res = await patchChat(
      selectedChat.id,
      {
        status: 'won',
        aiActive: false,
        needsManager: false,
        followUpNeeded: false,
        dealAmountSom: parsedAmount > 0 ? parsedAmount : null,
        logSystemText: label,
      },
      'won'
    );
    setShowDealForm(false);
    if (res?.createdOrder) {
      setInfoToast({
        text: `Заказ ${res.createdOrder.orderNumber} автоматически отправлен на производственную доску цеха.`,
        actionLabel: 'Открыть цех',
        onAction: onOpenProduction,
      });
      setTimeout(() => setInfoToast(null), 6000);
    }
  }

  async function handleSaveOrderDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedChat) return;
    await patchChat(selectedChat.id, { orderDetails: orderForm }, 'order');
    setOrderSavedFlash(true);
    setTimeout(() => setOrderSavedFlash(false), 2000);
  }

  async function toggleQuickVoiceRecording() {
    if (!selectedChat) return;
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    setErrorBanner(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recordStartRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          const base64 = result.split(',')[1] || '';
          if (base64) {
            handleSendAsClient({
              kind: 'voice',
              audioBase64: base64,
              audioMimeType: mimeType,
              audioDurationSec: durationSec,
            });
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorBanner('Нет доступа к микрофону. Разрешите микрофон в браузере или введите текст.');
    }
  }

  function handleQuickFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selectedChat) return;
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    const sizeLabel = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
    handleSendAsClient({
      kind: 'file',
      fileName: file.name,
      fileSize: sizeLabel,
      text: `Прислал файл макета: ${file.name}`,
    });
    e.target.value = '';
  }

  function renderTempLabel(temp: LeadTemperature) {
    if (temp === 'hot') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 bg-orange-50 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
          <Flame className="w-3 h-3" />
          {t.tempHot}
        </span>
      );
    }
    if (temp === 'warm') {
      return (
        <span className="inline-flex items-center text-[11px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
          {t.tempWarm}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center text-[11px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
        {t.tempCold}
      </span>
    );
  }

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-white">
      {/* LEFT PANE: MULTI-CHANNEL SORTED CHAT LIST */}
      <section className="w-full md:w-[325px] xl:w-[345px] border-r border-slate-200 flex flex-col min-h-0 shrink-0 bg-white">
        <div className="p-3.5 border-b border-slate-200 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600 transition-colors"
            />
          </div>

          {/* Primary Lead/Status Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                ['all', t.filterAll, counts.all],
                ['hot', t.filterHot, counts.hot],
                ['manager', t.filterManager, counts.manager],
                ['followup', t.filterFollowup, counts.followup],
                ['won', t.filterWon, counts.won],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label} <span className="tabular-nums text-slate-400">{count}</span>
              </button>
            ))}
          </div>

          {/* Channel Filter Strip: All / WhatsApp / Instagram / Telegram */}
          <div className="flex items-center gap-3 px-1 text-[11px]">
            {(
              [
                ['all', 'Все каналы'],
                ['whatsapp', 'WhatsApp'],
                ['instagram', 'Instagram'],
                ['telegram', 'Telegram'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setChannelFilter(key)}
                className={`transition-colors whitespace-nowrap ${
                  channelFilter === key
                    ? 'font-bold text-emerald-700 underline underline-offset-4'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredChats.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-800">{t.noChatsTitle}</p>
              <p className="text-xs text-slate-500 leading-relaxed">{t.noChatsDesc}</p>
              <button
                type="button"
                onClick={onOpenSimulator}
                className="px-3.5 py-2 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors"
              >
                {t.openSimulator}
              </button>
            </div>
          ) : (
            filteredChats.map((chat) => {
              const isSelected = selectedChat?.id === chat.id;
              const lastMsg = chat.messages[chat.messages.length - 1];
              const previewText = lastMsg
                ? lastMsg.kind === 'voice'
                  ? `Голосовое: ${lastMsg.transcript || lastMsg.text}`
                  : lastMsg.kind === 'file'
                  ? `Файл: ${lastMsg.fileName || lastMsg.text}`
                  : lastMsg.text
                : 'Новый диалог';

              return (
                <button
                  key={chat.id}
                  type="button"
                  onClick={() => onSelectChat(chat.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors flex flex-col gap-1.5 ${
                    isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {chat.customerName}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {chat.status === 'won' ? (
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded whitespace-nowrap">
                          {t.filterWon}
                        </span>
                      ) : (
                        renderTempLabel(chat.leadTemp)
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 truncate">{previewText}</p>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span className="font-medium text-slate-700">
                        {channelLabel(chat.channel)}
                      </span>
                      <span aria-hidden="true">·</span>
                      {chat.needsManager ? (
                        <span className="text-red-700 font-semibold truncate">
                          {t.needsManager}
                        </span>
                      ) : chat.followUpNeeded && chat.status === 'open' ? (
                        <span className="text-amber-700 font-medium truncate">
                          Follow-up
                        </span>
                      ) : chat.aiActive ? (
                        <span className="text-emerald-700 font-medium truncate">
                          AI 24/7
                        </span>
                      ) : (
                        <span className="text-slate-600 truncate">
                          {chat.assignedManager || t.managerReplied}
                        </span>
                      )}
                    </div>
                    <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                      {formatTime(chat.updatedAt)}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* CENTER PANE: ACTIVE CONVERSATION */}
      {selectedChat ? (
        <section className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-50/60">
          {/* Chat Header */}
          <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-[15px] font-bold text-slate-900 truncate">
                  {selectedChat.customerName}
                </h2>
                {selectedChat.status === 'won' ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t.dealClosed}
                    {selectedChat.dealAmountSom
                      ? ` · ${formatSom(selectedChat.dealAmountSom)}`
                      : ''}
                  </span>
                ) : (
                  renderTempLabel(selectedChat.leadTemp)
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                <span className="font-semibold text-slate-700">
                  {channelLabel(selectedChat.channel)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{selectedChat.phone}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedChat.aiActive ? t.aiModeActive : t.managerModeActive}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedChat.language === 'kg' ? 'Кыргызча' : 'Русский'}</span>
              </div>
            </div>

            {/* One-Click Actions: Взять чат / Калькулятор КП / Позвонить / Купил */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {selectedChat.aiActive ? (
                <button
                  type="button"
                  disabled={actionBusy === 'take'}
                  onClick={() =>
                    patchChat(
                      selectedChat.id,
                      {
                        aiActive: false,
                        needsManager: false,
                        assignedManager: 'Менеджер Panurtex',
                        logSystemText: 'Менеджер подключился к чату (AI на паузе)',
                      },
                      'take'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {t.takeChat}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={actionBusy === 'return'}
                  onClick={() =>
                    patchChat(
                      selectedChat.id,
                      {
                        aiActive: true,
                        logSystemText: 'Чат возвращён AI-ассистенту',
                      },
                      'return'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <Bot className="w-3.5 h-3.5" />
                  {t.returnToAi}
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowCalculator(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Calculator className="w-3.5 h-3.5 text-emerald-700" />
                {t.openCalculator}
              </button>

              <button
                type="button"
                disabled={actionBusy === 'call'}
                onClick={handleCallClient}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Phone className="w-3.5 h-3.5 text-slate-500" />
                {t.callClient}
              </button>

              <button
                type="button"
                onClick={() => setShowDealForm((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  selectedChat.status === 'won'
                    ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                    : 'text-slate-700 bg-white hover:bg-slate-50 border-slate-200'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                {t.markWon}
              </button>
            </div>
          </div>

          {/* Inline Deal Close Form -> auto-pushes to Workshop Production Board */}
          {showDealForm && (
            <form
              onSubmit={handleConfirmDeal}
              className="px-5 py-3 bg-emerald-50/80 border-b border-emerald-200 flex flex-wrap items-center gap-2.5"
            >
              <input
                type="text"
                inputMode="numeric"
                value={dealAmountInput}
                onChange={(e) => setDealAmountInput(e.target.value)}
                placeholder={t.dealAmountPlaceholder}
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-emerald-300 rounded-lg text-slate-900 font-mono-tabular focus:outline-none focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={actionBusy === 'won'}
                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 whitespace-nowrap"
              >
                {t.confirmWon}
              </button>
              <button
                type="button"
                onClick={() => setShowDealForm(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                {t.cancel}
              </button>
            </form>
          )}

          {infoToast && (
            <div className="px-5 py-2.5 bg-slate-900 text-white text-xs flex items-center justify-between gap-3">
              <span>{infoToast.text}</span>
              {infoToast.actionLabel && infoToast.onAction && (
                <button
                  type="button"
                  onClick={infoToast.onAction}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:text-emerald-200 whitespace-nowrap"
                >
                  {infoToast.actionLabel}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {errorBanner && (
            <div className="px-5 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-800 flex items-center justify-between gap-3">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="font-semibold underline shrink-0"
              >
                Скрыть
              </button>
            </div>
          )}

          {/* Escalation, Follow-up & Lead Reasoning Strip */}
          <div className="px-5 py-2.5 bg-white border-b border-slate-200 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3 text-xs text-slate-600">
              <span>
                <span className="font-semibold text-slate-800">{t.reasonPrefix}</span>{' '}
                {selectedChat.leadReason}
              </span>
              {selectedChat.needsManager ? (
                <span className="inline-flex items-center gap-1 text-red-700 font-semibold shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {t.needsManager}
                </span>
              ) : selectedChat.followUpNeeded && selectedChat.status === 'open' ? (
                <button
                  type="button"
                  disabled={generatingFollowup}
                  onClick={handleGenerateFollowup}
                  className="inline-flex items-center gap-1 text-amber-800 hover:text-amber-950 font-semibold shrink-0"
                >
                  <Clock className="w-3.5 h-3.5" />
                  {generatingFollowup ? 'Пишу follow-up...' : 'Напомнить клиенту (AI)'}
                </button>
              ) : null}
            </div>
            {selectedChat.needsManager && selectedChat.escalationReason && (
              <p className="text-xs text-red-700">
                <span className="font-semibold">{t.escalationPrefix}</span>{' '}
                {selectedChat.escalationReason}
              </p>
            )}
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-3.5">
            {selectedChat.messages.length === 0 && (
              <div className="py-12 text-center text-xs text-slate-500">
                Диалог пока пуст. Отправьте тестовое сообщение от имени клиента справа или в разделе «Тест ассистента».
              </div>
            )}

            {selectedChat.messages.map((msg) => {
              if (msg.sender === 'system') {
                return (
                  <div key={msg.id} className="flex justify-center my-2">
                    <span className="text-[11px] text-slate-500 bg-slate-100 px-3 py-1 rounded-md">
                      {msg.text} · <span className="font-mono-tabular">{formatTime(msg.timestamp)}</span>
                    </span>
                  </div>
                );
              }

              const isCustomer = msg.sender === 'customer';
              const isAi = msg.sender === 'ai';

              return (
                <div
                  key={msg.id}
                  className={`flex ${isCustomer ? 'justify-start' : 'justify-end'}`}
                >
                  <div
                    className={`max-w-[78%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                      isCustomer
                        ? 'bg-white border border-slate-200 text-slate-900'
                        : isAi
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-900 text-white'
                    }`}
                  >
                    {msg.kind === 'voice' && (
                      <div className="mb-2 space-y-2">
                        <div className="flex items-center gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 px-2.5 py-1.5 rounded-lg">
                          <Volume2 className="w-4 h-4 shrink-0" />
                          <span>{t.voiceMessage}</span>
                          {msg.audioDurationSec ? (
                            <span className="font-mono-tabular text-emerald-700">
                              0:{String(msg.audioDurationSec).padStart(2, '0')}
                            </span>
                          ) : null}
                        </div>
                        {msg.audioDataUrl && (
                          <audio
                            controls
                            src={msg.audioDataUrl}
                            className="h-8 w-full max-w-[260px]"
                          />
                        )}
                        <p className="text-xs text-slate-500 font-medium">{t.transcriptLabel}:</p>
                      </div>
                    )}

                    {msg.kind === 'file' && (
                      <div className="mb-2 flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-800">
                        <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{msg.fileName}</div>
                          <div className="text-[11px] text-slate-500">
                            {t.fileAttached}
                            {msg.fileSize ? ` · ${msg.fileSize}` : ''}
                          </div>
                        </div>
                      </div>
                    )}

                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>

                    {/* Portfolio Sample Photos sent by AI or Manager */}
                    {msg.attachedSamples && msg.attachedSamples.length > 0 && (
                      <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {msg.attachedSamples.map((sample) => (
                          <div
                            key={sample.id}
                            className="rounded-lg overflow-hidden bg-white text-slate-900 border border-black/10"
                          >
                            <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                              <img
                                src={sample.imageUrl}
                                alt={sample.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-2">
                              <div className="text-[11px] font-bold text-slate-900 leading-snug">
                                {sample.title}
                              </div>
                              <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                                {sample.caption}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div
                      className={`mt-1.5 flex items-center justify-end gap-1.5 text-[11px] ${
                        isCustomer
                          ? 'text-slate-400'
                          : isAi
                          ? 'text-emerald-100'
                          : 'text-slate-300'
                      }`}
                    >
                      <span>
                        {isCustomer
                          ? selectedChat.customerName
                          : isAi
                          ? msg.senderName || t.aiReplied
                          : msg.senderName || t.managerReplied}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{formatTime(msg.timestamp)}</span>
                      {isAi && msg.responseTimeMs ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {(msg.responseTimeMs / 1000).toFixed(1)}s
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}

            {sendingClient && (
              <div className="flex justify-end">
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-2.5 text-xs flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Panurtex AI готовит ответ и обновляет карточку заказа...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Manager Composer with AI Follow-Up & Portfolio Sample Picker */}
          <div className="bg-white border-t border-slate-200 p-4 space-y-2.5">
            {selectedChat.aiActive && (
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                <span>{t.composerAiBanner}</span>
              </div>
            )}

            {/* Portfolio Sample Quick-Insert Drawer */}
            {showSamplePicker && portfolioSamples.length > 0 && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Отправить фото примера работ Panurtex</span>
                  <button
                    type="button"
                    onClick={() => setShowSamplePicker(false)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    Закрыть
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {portfolioSamples.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      disabled={sendingManager}
                      onClick={() =>
                        sendManagerPayload({
                          text: `${sample.title} — ${sample.caption}`,
                          sampleIds: [sample.id],
                        })
                      }
                      className="text-left bg-white border border-slate-200 hover:border-emerald-600 rounded-lg overflow-hidden transition-colors"
                    >
                      <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                        <img
                          src={sample.imageUrl}
                          alt={sample.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-1.5 text-[11px] font-semibold text-slate-800 truncate">
                        {sample.category}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                disabled={generatingFollowup}
                onClick={handleGenerateFollowup}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {generatingFollowup ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Clock className="w-3 h-3" />
                )}
                {t.generateFollowup}
              </button>

              <button
                type="button"
                onClick={() => setShowSamplePicker((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <ImageIcon className="w-3 h-3" />
                {t.attachSample}
              </button>

              {MANAGER_QUICK_REPLIES.map((tpl, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setManagerDraft(tpl)}
                  className="text-[11px] text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  {tpl.slice(0, 38)}...
                </button>
              ))}
            </div>

            <form onSubmit={handleSendManagerMessage} className="flex items-center gap-2">
              <input
                type="text"
                value={managerDraft}
                onChange={(e) => setManagerDraft(e.target.value)}
                placeholder={t.composerPlaceholder}
                className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={sendingManager || !managerDraft.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {sendingManager ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {t.send}
              </button>
            </form>
          </div>
        </section>
      ) : (
        <section className="flex-1 flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Выберите чат слева
        </section>
      )}

      {/* RIGHT PANE: ORDER DETAILS & LIVE CUSTOMER TEST */}
      {selectedChat && (
        <aside className="hidden lg:flex w-[305px] border-l border-slate-200 bg-white flex-col min-h-0 overflow-y-auto shrink-0">
          <div className="p-4 border-b border-slate-200">
            <h3 className="text-xs font-semibold text-slate-500 tracking-wide mb-3">
              {t.orderCardTitle}
            </h3>

            <form onSubmit={handleSaveOrderDetails} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {t.fieldService}
                </label>
                <input
                  type="text"
                  value={orderForm.service}
                  onChange={(e) => setOrderForm({ ...orderForm, service: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    {t.fieldQuantity}
                  </label>
                  <input
                    type="text"
                    value={orderForm.quantity}
                    onChange={(e) => setOrderForm({ ...orderForm, quantity: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 font-mono-tabular focus:outline-none focus:bg-white focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    {t.fieldDeadline}
                  </label>
                  <input
                    type="text"
                    value={orderForm.deadline}
                    onChange={(e) => setOrderForm({ ...orderForm, deadline: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  {t.fieldEstimate}
                </label>
                <input
                  type="text"
                  value={orderForm.estimatedSum}
                  onChange={(e) => setOrderForm({ ...orderForm, estimatedSum: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 font-mono-tabular focus:outline-none focus:bg-white focus:border-emerald-600"
                />
              </div>

              <div className="flex items-center justify-between text-xs py-1">
                <span className="text-slate-500">{t.fieldMockup}</span>
                <span
                  className={
                    orderForm.hasMockup
                      ? 'font-semibold text-emerald-700'
                      : 'text-slate-500'
                  }
                >
                  {orderForm.hasMockup ? t.mockupYes : t.mockupNo}
                </span>
              </div>

              <button
                type="submit"
                disabled={actionBusy === 'order'}
                className="w-full py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors"
              >
                {orderSavedFlash ? t.saved : t.saveOrderDetails}
              </button>
            </form>
          </div>

          {/* Manual Lead Temperature Selector */}
          <div className="p-4 border-b border-slate-200 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-500 tracking-wide">Статус лида</h3>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['hot', t.tempHot],
                  ['warm', t.tempWarm],
                  ['cold', t.tempCold],
                ] as const
              ).map(([tempKey, label]) => (
                <button
                  key={tempKey}
                  type="button"
                  onClick={() => patchChat(selectedChat.id, { leadTemp: tempKey }, 'temp')}
                  className={`py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                    selectedChat.leadTemp === tempKey
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Inline Client Simulator */}
          <div className="p-4 space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-800">{t.quickClientTest}</h3>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                Отправьте текст, голосовое или макет от имени {selectedChat.customerName}, чтобы проверить живую реакцию AI.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (clientTestDraft.trim()) {
                  handleSendAsClient({ kind: 'text', text: clientTestDraft.trim() });
                }
              }}
              className="space-y-2"
            >
              <textarea
                rows={2}
                value={clientTestDraft}
                onChange={(e) => setClientTestDraft(e.target.value)}
                placeholder={t.quickClientPlaceholder}
                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600 resize-none"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  disabled={sendingClient || !clientTestDraft.trim()}
                  className="flex-1 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-50"
                >
                  {t.sendAsClient}
                </button>
                <button
                  type="button"
                  onClick={toggleQuickVoiceRecording}
                  title={isRecording ? t.stopRecording : t.recordVoice}
                  className={`p-2 rounded-lg border transition-colors ${
                    isRecording
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {isRecording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title={t.attachMockup}
                  className="p-2 rounded-lg bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.svg,.ai,.cdr,.eps"
                  onChange={handleQuickFileSelected}
                  className="hidden"
                />
              </div>
            </form>
          </div>
        </aside>
      )}

      {/* Wholesale Quote Calculator + Printable PDF Proposal Modal */}
      {showCalculator && selectedChat && (
        <QuoteCalculatorModal
          chat={selectedChat}
          onClose={() => setShowCalculator(false)}
          onSendQuoteToChat={async (quoteText, orderPatch) => {
            await sendManagerPayload({
              text: quoteText,
              kind: 'quote',
              orderDetailsPatch: orderPatch,
            });
          }}
        />
      )}
    </div>
  );
}
