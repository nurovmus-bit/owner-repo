import React, { useEffect, useState } from 'react';
import { Check, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import type { KnowledgeBase, PortfolioSample, ServiceCatalogItem } from '../types.ts';
import { UI_COPY } from '../i18n.ts';
import type { UiLang } from '../i18n.ts';

interface KnowledgeViewProps {
  knowledge: KnowledgeBase | null;
  onKnowledgeSaved: (kb: KnowledgeBase) => void;
  lang: UiLang;
}

export function KnowledgeView({
  knowledge,
  onKnowledgeSaved,
  lang,
}: KnowledgeViewProps) {
  const t = UI_COPY[lang];
  const [draft, setDraft] = useState<KnowledgeBase | null>(knowledge);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (knowledge) setDraft(knowledge);
  }, [knowledge]);

  if (!draft) {
    return (
      <div className="flex-1 flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Загрузка базы знаний Panurtex...
      </div>
    );
  }

  function updateService(index: number, patch: Partial<ServiceCatalogItem>) {
    if (!draft) return;
    const next = [...draft.services];
    next[index] = { ...next[index], ...patch };
    setDraft({ ...draft, services: next });
  }

  function updateSample(index: number, patch: Partial<PortfolioSample>) {
    if (!draft) return;
    const next = [...(draft.portfolioSamples ?? [])];
    next[index] = { ...next[index], ...patch };
    setDraft({ ...draft, portfolioSamples: next });
  }

  function addService() {
    if (!draft) return;
    const newItem: ServiceCatalogItem = {
      id: `svc-${Date.now()}`,
      category: 'Новая категория',
      title: 'Название услуги',
      priceFrom: 'от 100 сом',
      turnaround: '1–3 рабочих дня',
      minOrder: 'от 1 шт.',
      description: 'Краткое описание услуги, материалов и условий.',
      requiresManagerQuote: false,
    };
    setDraft({ ...draft, services: [...draft.services, newItem] });
  }

  function removeService(index: number) {
    if (!draft) return;
    setDraft({
      ...draft,
      services: draft.services.filter((_, i) => i !== index),
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setError(null);
    try {
      const resp = await fetch('/api/knowledge', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Ошибка сохранения');
      onKnowledgeSaved(data.knowledge);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
      <form onSubmit={handleSave} className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">{t.kbTitle}</h1>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">{t.kbSubtitle}</p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={addService}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {t.addService}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : savedNotice ? (
                <Check className="w-4 h-4" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {savedNotice ? t.saved : t.saveKnowledge}
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-800 rounded-lg">
            {error}
          </div>
        )}

        {/* Services & Price Catalog */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Услуги и прайс Panurtex</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ассистент использует именно эти цены и сроки в ответах клиентам
              </p>
            </div>
            <span className="font-mono-tabular text-xs text-slate-500">
              {draft.services.length} позиций
            </span>
          </div>

          <div className="divide-y divide-slate-200">
            {draft.services.map((svc, idx) => (
              <div key={svc.id} className="p-5 space-y-3.5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Категория
                    </label>
                    <input
                      type="text"
                      value={svc.category}
                      onChange={(e) => updateService(idx, { category: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Цена (ориентир)
                    </label>
                    <input
                      type="text"
                      value={svc.priceFrom}
                      onChange={(e) => updateService(idx, { priceFrom: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg text-emerald-800 font-semibold focus:outline-none focus:bg-white focus:border-emerald-600"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Срок изготовления
                    </label>
                    <input
                      type="text"
                      value={svc.turnaround}
                      onChange={(e) => updateService(idx, { turnaround: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Мин. тираж
                    </label>
                    <input
                      type="text"
                      value={svc.minOrder}
                      onChange={(e) => updateService(idx, { minOrder: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                    />
                  </div>
                  <div className="md:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeService(idx)}
                      title="Удалить услугу"
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Полное название
                    </label>
                    <input
                      type="text"
                      value={svc.title}
                      onChange={(e) => updateService(idx, { title: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                    />
                  </div>
                  <div className="md:col-span-8">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Описание и детали для ответов ассистента
                    </label>
                    <textarea
                      rows={2}
                      value={svc.description}
                      onChange={(e) => updateService(idx, { description: e.target.value })}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600 resize-none"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={svc.requiresManagerQuote}
                    onChange={(e) =>
                      updateService(idx, { requiresManagerQuote: e.target.checked })
                    }
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>Всегда отмечать «Нужен менеджер» для точного расчёта этой услуги</span>
                </label>
              </div>
            ))}
          </div>
        </section>

        {/* Portfolio Samples Gallery (Used by AI Auto-Photo & Managers) */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Галерея примеров работ (Авто-ответ с фото)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Когда клиент спрашивает «как выглядит печать?» или «үлгү сүрөт барбы?», ассистент автоматически прикрепляет подходящее фото
              </p>
            </div>
            <span className="font-mono-tabular text-xs text-slate-500 shrink-0">
              {(draft.portfolioSamples ?? []).length} фото
            </span>
          </div>

          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(draft.portfolioSamples ?? []).map((sample, idx) => (
              <div
                key={sample.id}
                className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50/50 flex flex-col"
              >
                <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                  <img
                    src={sample.imageUrl}
                    alt={sample.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3 space-y-2 flex-1">
                  <div className="text-[11px] font-semibold text-emerald-700">
                    {sample.category}
                  </div>
                  <input
                    type="text"
                    value={sample.title}
                    onChange={(e) => updateSample(idx, { title: e.target.value })}
                    className="w-full px-2 py-1 text-xs font-semibold bg-white border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                  <textarea
                    rows={2}
                    value={sample.caption}
                    onChange={(e) => updateSample(idx, { caption: e.target.value })}
                    className="w-full px-2 py-1 text-[11px] bg-white border border-slate-200 rounded text-slate-600 focus:outline-none focus:border-emerald-600 resize-none"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Company Details & Strict Guardrails */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Адрес, режим работы и приём файлов
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Частые вопросы клиентов</p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Адрес и доставка
                </label>
                <input
                  type="text"
                  value={draft.guardrails.address}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      guardrails: { ...draft.guardrails, address: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Режим работы
                  </label>
                  <input
                    type="text"
                    value={draft.guardrails.workingHours}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        guardrails: { ...draft.guardrails, workingHours: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Контактный телефон
                  </label>
                  <input
                    type="text"
                    value={draft.guardrails.phone}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        guardrails: { ...draft.guardrails, phone: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Инструкция: как прислать файл / макет
                </label>
                <textarea
                  rows={3}
                  value={draft.guardrails.fileInstructions}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      guardrails: {
                        ...draft.guardrails,
                        fileInstructions: e.target.value,
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600 resize-none"
                />
              </div>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Правила и ограничения ассистента
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Защита от выдумок и корректная передача менеджеру
              </p>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              {(
                [
                  [
                    'noHallucinationRule',
                    'Чего не знает — не выдумывает, а передаёт менеджеру',
                  ],
                  [
                    'neverEvaluateMockups',
                    'Файлы дизайна и макеты не оценивает — всегда зовёт менеджера',
                  ],
                  [
                    'escalateNonStandardOrders',
                    'Точную цену на нестандартные и оптовые заказы передаёт менеджеру',
                  ],
                  [
                    'bilingualAutoDetect',
                    'Автоматически отвечает на языке клиента (кыргызский и русский)',
                  ],
                  [
                    'collectOrderDetails',
                    'Автоматически собирает услугу, тираж и срок в карточку заказа',
                  ],
                  [
                    'autoSendPortfolioSamples',
                    'Автоматически прикрепляет фото примеров работ по запросу клиента',
                  ],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className="flex items-start gap-2.5 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={draft.guardrails[field]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        guardrails: {
                          ...draft.guardrails,
                          [field]: e.target.checked,
                        },
                      })
                    }
                    className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>{label}</span>
                </label>
              ))}

              <div className="pt-2 space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-500">
                  AI-движок для ответов (голосовые всегда через Gemini)
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['auto', 'Авто (Claude / Gemini)'],
                      ['claude', 'Claude (Anthropic)'],
                      ['gemini', 'Gemini'],
                    ] as const
                  ).map(([provider, label]) => (
                    <button
                      key={provider}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          guardrails: { ...draft.guardrails, aiProvider: provider },
                        })
                      }
                      className={`py-1.5 text-[11px] font-medium rounded-md transition-colors truncate px-1 ${
                        (draft.guardrails.aiProvider || 'auto') === provider
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-500">
                  Режим скорости и точности AI-ответов
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['fast', 'Быстрый (~1–2с)'],
                      ['balanced', 'Баланс'],
                      ['accurate', 'Макс. точность'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          guardrails: { ...draft.guardrails, aiSpeedMode: mode },
                        })
                      }
                      className={`py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                        (draft.guardrails.aiSpeedMode || 'fast') === mode
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Тон и стиль общения в мессенджерах
                </label>
                <textarea
                  rows={2}
                  value={draft.guardrails.toneNotes}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      guardrails: { ...draft.guardrails, toneNotes: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600 resize-none"
                />
              </div>
            </div>
          </section>
        </div>
      </form>
    </div>
  );
}
