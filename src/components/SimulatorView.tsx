import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  FileText,
  Flame,
  Loader2,
  Mic,
  Paperclip,
  RotateCcw,
  Send,
  Square,
  Volume2,
} from 'lucide-react';
import type { ChatConversation } from '../types.ts';
import { UI_COPY, formatTime } from '../i18n.ts';
import type { UiLang } from '../i18n.ts';

interface SimulatorViewProps {
  simChat: ChatConversation | null;
  onCreateSimChat: () => Promise<ChatConversation | null>;
  onChatUpdated: (chat: ChatConversation) => void;
  onOpenInInbox: (chatId: string) => void;
  lang: UiLang;
}

const TEST_SCENARIOS = [
  {
    label: '200 футболок (RU · Горячий)',
    kind: 'text' as const,
    text: 'Здравствуйте! Нужно 200 футболок с нашим логотипом на груди к следующей среде. Сколько выйдет по цене?',
  },
  {
    label: 'Показать фото примеров DTF и вышивки (Авто-фото)',
    kind: 'text' as const,
    text: 'Здравствуйте! Покажите пожалуйста фото примеров вашей DTF-печати на худи и машинной вышивки на кепках?',
  },
  {
    label: 'Кыргызча: Вышивка кепкага (KG · Менеджер)',
    kind: 'text' as const,
    text: 'Саламатсыздарбы! 50 кепкага машиналык сайма (вышивка) менен логотип түшүрүп бересиздерби? Үлгү сүрөтүңөр барбы?',
  },
  {
    label: 'Голосовое про спорт форму (KG · Voice)',
    kind: 'voice' as const,
    text: 'Саламатсызбы, биздин спорт командага 35 формага сублимация жасатыш керек эле, үлгү сүрөтү жана дарегиңиздер барбы?',
  },
  {
    label: 'Отправить макет (Файл · Проверка менеджером)',
    kind: 'file' as const,
    fileName: 'Company_Merch_2026.cdr',
    fileSize: '3.8 MB',
    text: 'Вот наш макет в CorelDraw, посмотрите пожалуйста, подойдёт ли для DTF печати?',
  },
];

export function SimulatorView({
  simChat,
  onCreateSimChat,
  onChatUpdated,
  onOpenInInbox,
  lang,
}: SimulatorViewProps) {
  const t = UI_COPY[lang];
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [simChat?.messages.length, busy]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  async function ensureActiveChat(): Promise<ChatConversation | null> {
    if (simChat) return simChat;
    return await onCreateSimChat();
  }

  async function dispatchMessage(payload: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const target = await ensureActiveChat();
      if (!target) throw new Error('Не удалось создать тестовый чат');

      const resp = await fetch(`/api/chats/${target.id}/customer-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (data.chat) onChatUpdated(data.chat);
      if (!resp.ok) throw new Error(data.error || 'Ошибка AI-ассистента');
      setInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось получить ответ AI');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleRecording() {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      setRecordingSeconds(0);

      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      const startedAt = Date.now();
      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.split(',')[1] || '';
          if (base64) {
            dispatchMessage({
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
      setError(
        'Микрофон недоступен в браузере. Проверьте голосовое через кнопку сценария или разрешите доступ к микрофону.'
      );
    }
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    const sizeLabel = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
    dispatchMessage({
      kind: 'file',
      fileName: file.name,
      fileSize: sizeLabel,
      text: `Отправляю макет (${file.name}), посмотрите пожалуйста`,
    });
    e.target.value = '';
  }

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">{t.simTitle}</h1>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">{t.simSubtitle}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onCreateSimChat()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.resetSimChat}
            </button>
            {simChat && (
              <button
                type="button"
                onClick={() => onOpenInInbox(simChat.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
              >
                {t.openInInbox}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* One-Click Scenarios */}
        <div className="flex flex-wrap items-center gap-2">
          {TEST_SCENARIOS.map((sc, idx) => (
            <button
              key={idx}
              type="button"
              disabled={busy}
              onClick={() => dispatchMessage(sc)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-emerald-500 hover:text-emerald-800 rounded-lg transition-colors disabled:opacity-50"
            >
              {sc.label}
            </button>
          ))}
        </div>

        {/* 2-Column Split: Simulator + AI Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl flex flex-col h-[580px] overflow-hidden">
            <div className="px-4 py-3 bg-emerald-800 text-white flex items-center justify-between">
              <div>
                <div className="text-sm font-bold">Panurtex · WhatsApp Бизнес</div>
                <div className="text-[11px] text-emerald-100">
                  AI-ассистент 24/7 · Кыргызский и русский · Голосовые + Авто-фото примеров
                </div>
              </div>
              <span className="font-mono-tabular text-[11px] text-emerald-200">
                +996 700 264 555
              </span>
            </div>

            {error && (
              <div className="px-4 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-800 flex items-center justify-between">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="font-semibold underline"
                >
                  Закрыть
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
              {(!simChat || simChat.messages.length === 0) && (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
                  <p className="text-sm font-semibold text-slate-800">
                    Напишите как клиент Panurtex или запишите голосовое
                  </p>
                  <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                    Попробуйте спросить цену DTF-печати, попросить фото примеров работ, записать голос на кыргызском или отправить файл макета.
                  </p>
                </div>
              )}

              {simChat?.messages.map((msg) => {
                if (msg.sender === 'system') return null;
                const isClient = msg.sender === 'customer';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isClient ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[84%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        isClient
                          ? 'bg-emerald-700 text-white'
                          : 'bg-white border border-slate-200 text-slate-900'
                      }`}
                    >
                      {msg.kind === 'voice' && (
                        <div className="mb-1.5 flex items-center gap-2 text-xs text-emerald-100">
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Голосовое сообщение</span>
                          {msg.audioDurationSec ? (
                            <span className="font-mono-tabular">
                              0:{String(msg.audioDurationSec).padStart(2, '0')}
                            </span>
                          ) : null}
                        </div>
                      )}
                      {msg.kind === 'file' && (
                        <div className="mb-1.5 flex items-center gap-2 text-xs text-emerald-100 bg-emerald-800/60 px-2.5 py-1.5 rounded-md">
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate font-medium">{msg.fileName}</span>
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>

                      {msg.attachedSamples && msg.attachedSamples.length > 0 && (
                        <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {msg.attachedSamples.map((sample) => (
                            <div
                              key={sample.id}
                              className="rounded-lg overflow-hidden bg-slate-50 border border-slate-200"
                            >
                              <div className="aspect-[4/3] overflow-hidden">
                                <img
                                  src={sample.imageUrl}
                                  alt={sample.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="p-2">
                                <div className="text-[11px] font-bold text-slate-900">
                                  {sample.title}
                                </div>
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  {sample.caption}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div
                        className={`mt-1 text-[10px] text-right font-mono-tabular ${
                          isClient ? 'text-emerald-200' : 'text-slate-400'
                        }`}
                      >
                        {!isClient && msg.sender === 'ai' ? 'AI · ' : ''}
                        {formatTime(msg.timestamp)}
                      </div>
                    </div>
                  </div>
                );
              })}

              {busy && (
                <div className="flex justify-start">
                  <div className="bg-white border border-slate-200 text-slate-600 rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                    <span>Ассистент печатает...</span>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (input.trim()) dispatchMessage({ kind: 'text', text: input.trim() });
              }}
              className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                title={t.attachMockup}
                className="p-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.svg,.ai,.cdr,.eps"
                onChange={handleFileUpload}
                className="hidden"
              />

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={isRecording}
                placeholder={
                  isRecording
                    ? `Идёт запись голосового... 0:${String(recordingSeconds).padStart(2, '0')}`
                    : 'Напишите сообщение на русском или кыргызском...'
                }
                className="flex-1 px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600"
              />

              <button
                type="button"
                disabled={busy}
                onClick={handleToggleRecording}
                title={isRecording ? t.stopRecording : t.recordVoice}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  isRecording
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    <span className="font-mono-tabular">
                      0:{String(recordingSeconds).padStart(2, '0')}
                    </span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    <span className="hidden sm:inline">Голос</span>
                  </>
                )}
              </button>

              <button
                type="submit"
                disabled={busy || isRecording || !input.trim()}
                className="p-2.5 bg-emerald-700 text-white hover:bg-emerald-800 rounded-lg transition-colors shrink-0 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between h-[580px] overflow-y-auto">
            <div className="space-y-5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">{t.inspectorTitle}</h2>
                <p className="text-xs text-slate-500 mt-1">
                  То, что видит команда Panurtex в Общем inbox сразу после каждого сообщения клиента.
                </p>
              </div>

              {simChat ? (
                <>
                  <div className="border-t border-slate-100 pt-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Температура лида</span>
                      {simChat.leadTemp === 'hot' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-orange-700 bg-orange-50 px-2 py-0.5 rounded">
                          <Flame className="w-3.5 h-3.5" />
                          {t.tempHot}
                        </span>
                      ) : simChat.leadTemp === 'warm' ? (
                        <span className="font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                          {t.tempWarm}
                        </span>
                      ) : (
                        <span className="font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                          {t.tempCold}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <span className="font-semibold text-slate-900">Причина оценки: </span>
                      {simChat.leadReason}
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Передача менеджеру</span>
                      {simChat.needsManager ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Отмечено для менеджера
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-medium">
                          Обрабатывает AI самостоятельно
                        </span>
                      )}
                    </div>

                    {simChat.needsManager && simChat.escalationReason && (
                      <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg p-3">
                        {simChat.escalationReason}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-slate-100 pt-4 space-y-2.5">
                    <h3 className="text-xs font-semibold text-slate-500">
                      Собранные детали заказа
                    </h3>
                    <dl className="divide-y divide-slate-100 text-xs">
                      <div className="py-2 flex justify-between gap-3">
                        <dt className="text-slate-500">{t.fieldService}</dt>
                        <dd className="font-medium text-slate-900 text-right">
                          {simChat.orderDetails.service}
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between gap-3">
                        <dt className="text-slate-500">{t.fieldQuantity}</dt>
                        <dd className="font-mono-tabular font-medium text-slate-900 text-right">
                          {simChat.orderDetails.quantity}
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between gap-3">
                        <dt className="text-slate-500">{t.fieldDeadline}</dt>
                        <dd className="font-medium text-slate-900 text-right">
                          {simChat.orderDetails.deadline}
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between gap-3">
                        <dt className="text-slate-500">{t.fieldEstimate}</dt>
                        <dd className="font-mono-tabular font-semibold text-emerald-700 text-right">
                          {simChat.orderDetails.estimatedSum}
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between gap-3">
                        <dt className="text-slate-500">{t.fieldMockup}</dt>
                        <dd className="font-medium text-slate-900 text-right">
                          {simChat.orderDetails.hasMockup ? t.mockupYes : t.mockupNo}
                        </dd>
                      </div>
                      <div className="py-2 flex justify-between gap-3">
                        <dt className="text-slate-500">Язык клиента</dt>
                        <dd className="font-medium text-slate-900 text-right">
                          {simChat.language === 'kg' ? 'Кыргызский' : 'Русский'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </>
              ) : (
                <div className="py-12 text-center text-xs text-slate-500">
                  Отправьте первое сообщение слева — здесь мгновенно появятся температура лида, причина и собранные параметры заказа.
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
              Если клиент просит показать примеры работ («үлгү сүрөт барбы», «покажите примеры DTF»), ассистент автоматически прикрепляет реальные фото из галереи Panurtex.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
