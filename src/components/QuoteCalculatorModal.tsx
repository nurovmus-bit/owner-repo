import { useMemo, useState } from 'react';
import { Calculator, Loader2, Printer, Send, X } from 'lucide-react';
import type { ChatConversation } from '../types.ts';
import { formatSom } from '../i18n.ts';
import { PanurtexLogo } from './PanurtexLogo.tsx';

interface QuoteCalculatorModalProps {
  chat: ChatConversation;
  onClose: () => void;
  onSendQuoteToChat: (
    text: string,
    orderPatch: { service: string; quantity: string; estimatedSum: string }
  ) => Promise<void>;
}

interface PrintMethodOption {
  id: string;
  label: string;
  basePriceSom: number;
  turnaround: string;
}

const PRINT_METHODS: PrintMethodOption[] = [
  { id: 'dtf', label: 'DTF-печать', basePriceSom: 180, turnaround: '1–3 рабочих дня' },
  { id: 'sublimation', label: 'Сублимация', basePriceSom: 95, turnaround: '1–2 рабочих дня' },
  { id: 'embroidery', label: 'Машинная вышивка', basePriceSom: 160, turnaround: '2–5 рабочих дней' },
  { id: 'flags', label: 'Флаги и виндеры', basePriceSom: 850, turnaround: '2–4 рабочих дня' },
  { id: 'corporate', label: 'Корпоративный мерч', basePriceSom: 210, turnaround: '3–7 рабочих дней' },
];

const BLANK_GARMENTS = [
  { id: 'none', label: 'Без изделия (только нанесение)', priceSom: 0 },
  { id: 'tshirt', label: 'Футболка хлопок 200 г/м²', priceSom: 450 },
  { id: 'polo', label: 'Поло пике корпоративное', priceSom: 680 },
  { id: 'hoodie', label: 'Худи футер 3-нитка', priceSom: 1350 },
  { id: 'cap', label: 'Кепка 6-клинка', priceSom: 290 },
];

function extractInitialQty(qtyStr: string): number {
  const m = qtyStr.match(/\d+/);
  if (!m) return 50;
  const n = Number(m[0]);
  return n > 0 && n <= 10000 ? n : 50;
}

function detectInitialMethod(serviceStr: string): string {
  const s = serviceStr.toLowerCase();
  if (s.includes('вышив')) return 'embroidery';
  if (s.includes('сублим')) return 'sublimation';
  if (s.includes('флаг') || s.includes('баннер')) return 'flags';
  if (s.includes('корпорат')) return 'corporate';
  return 'dtf';
}

function getDiscountPercent(qty: number): number {
  if (qty >= 200) return 25;
  if (qty >= 50) return 18;
  if (qty >= 20) return 10;
  return 0;
}

export function QuoteCalculatorModal({
  chat,
  onClose,
  onSendQuoteToChat,
}: QuoteCalculatorModalProps) {
  const [methodId, setMethodId] = useState(() => detectInitialMethod(chat.orderDetails.service));
  const [blankId, setBlankId] = useState('none');
  const [quantity, setQuantity] = useState(() => extractInitialQty(chat.orderDetails.quantity));
  const [doubleSided, setDoubleSided] = useState(false);
  const [includeDelivery, setIncludeDelivery] = useState(false);
  const [sending, setSending] = useState(false);
  const [previewProposal, setPreviewProposal] = useState(false);

  const method = PRINT_METHODS.find((m) => m.id === methodId) ?? PRINT_METHODS[0];
  const blank = BLANK_GARMENTS.find((b) => b.id === blankId) ?? BLANK_GARMENTS[0];

  const calc = useMemo(() => {
    const safeQty = Math.max(1, Math.min(quantity || 1, 50000));
    const discountPct = getDiscountPercent(safeQty);
    const printPerUnit = method.basePriceSom * (doubleSided ? 1.65 : 1);
    const rawUnit = Math.round(printPerUnit + blank.priceSom);
    const discountedPrintPerUnit = Math.round(printPerUnit * (1 - discountPct / 100));
    const finalUnit = discountedPrintPerUnit + blank.priceSom;
    const subtotal = rawUnit * safeQty;
    const afterDiscount = finalUnit * safeQty;
    const discountAmount = subtotal - afterDiscount;
    const deliverySom = includeDelivery ? 300 : 0;
    const grandTotal = afterDiscount + deliverySom;

    return {
      safeQty,
      discountPct,
      finalUnit,
      subtotal,
      discountAmount,
      deliverySom,
      grandTotal,
    };
  }, [method, blank, quantity, doubleSided, includeDelivery]);

  const quoteNumber = useMemo(
    () => `КП-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`,
    []
  );

  function buildMessageText(): string {
    const itemDesc =
      blank.id === 'none'
        ? `${method.label}${doubleSided ? ' (2 стороны)' : ''}`
        : `${method.label}${doubleSided ? ' (2 стороны)' : ''} + ${blank.label}`;

    if (chat.language === 'kg') {
      return `Коммерциялык эсеп (Panurtex):\n• Кызмат: ${itemDesc}\n• Тираж: ${calc.safeQty} даана\n• 1 даананын баасы: ${formatSom(calc.finalUnit)}${calc.discountPct > 0 ? ` (опт арзандатуу -${calc.discountPct}%)` : ''}${calc.deliverySom > 0 ? `\n• Бишкек боюнча жеткирүү: ${formatSom(calc.deliverySom)}` : ''}\n• Жалпы сумма: ${formatSom(calc.grandTotal)}\n• Даярдоо мөөнөтү: ${method.turnaround}\n\nМакетти бекитсек, бүгүн ишке киргизебиз!`;
    }

    return `Коммерческий расчёт (Panurtex):\n• Услуга: ${itemDesc}\n• Тираж: ${calc.safeQty} шт.\n• Цена за шт.: ${formatSom(calc.finalUnit)}${calc.discountPct > 0 ? ` (оптовая скидка -${calc.discountPct}%)` : ''}${calc.deliverySom > 0 ? `\n• Доставка по Бишкеку: ${formatSom(calc.deliverySom)}` : ''}\n• Итого: ${formatSom(calc.grandTotal)}\n• Срок изготовления: ${method.turnaround}\n\nЕсли расчёт подходит — подтвердите, и мы запустим заказ в работу.`;
  }

  async function handleSendToChat() {
    if (sending) return;
    setSending(true);
    try {
      await onSendQuoteToChat(buildMessageText(), {
        service:
          blank.id === 'none' ? method.label : `${method.label} + ${blank.label}`,
        quantity: `${calc.safeQty} шт.`,
        estimatedSum: formatSom(calc.grandTotal),
      });
      onClose();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-4 h-4 text-emerald-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Оптовый калькулятор и КП — {chat.customerName}
              </h2>
              <p className="text-xs text-slate-500">
                Автоматические скидки от объёма: 20+ (-10%), 50+ (-18%), 200+ (-25%)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setPreviewProposal(false)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  !previewProposal ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Калькулятор
              </button>
              <button
                type="button"
                onClick={() => setPreviewProposal(true)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  previewProposal ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Бланк КП (PDF)
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
              aria-label="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {!previewProposal ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              {/* Controls */}
              <div className="md:col-span-7 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Технология нанесения
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PRINT_METHODS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMethodId(m.id)}
                        className={`text-left px-3 py-2.5 rounded-lg border transition-colors ${
                          methodId === m.id
                            ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-semibold">{m.label}</div>
                        <div className="text-[11px] font-mono-tabular text-slate-500 mt-0.5">
                          база {formatSom(m.basePriceSom)} · {m.turnaround}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Тираж (штук)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50000}
                      value={quantity}
                      onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-3 py-2 text-sm font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                    />
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {[10, 50, 100, 200].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setQuantity(preset)}
                          className="px-2 py-0.5 text-[11px] font-mono-tabular bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Изделие (бланк Panurtex)
                    </label>
                    <select
                      value={blankId}
                      onChange={(e) => setBlankId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-600"
                    >
                      {BLANK_GARMENTS.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.label} {g.priceSom > 0 ? `(+${g.priceSom} сом)` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={doubleSided}
                      onChange={(e) => setDoubleSided(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Двустороннее нанесение (грудь + спина, коэффициент ×1.65)</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeDelivery}
                      onChange={(e) => setIncludeDelivery(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span>Курьерская доставка по г. Бишкек (+300 сом)</span>
                  </label>
                </div>
              </div>

              {/* Summary Box */}
              <div className="md:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-slate-900">Итоговый расчёт</h3>
                  <dl className="divide-y divide-slate-200 text-xs">
                    <div className="py-2 flex justify-between">
                      <dt className="text-slate-500">Тираж</dt>
                      <dd className="font-mono-tabular font-semibold text-slate-900">
                        {calc.safeQty} шт.
                      </dd>
                    </div>
                    <div className="py-2 flex justify-between">
                      <dt className="text-slate-500">Цена за 1 шт.</dt>
                      <dd className="font-mono-tabular font-semibold text-slate-900">
                        {formatSom(calc.finalUnit)}
                      </dd>
                    </div>
                    <div className="py-2 flex justify-between">
                      <dt className="text-slate-500">Оптовая скидка</dt>
                      <dd className="font-mono-tabular font-semibold text-emerald-700">
                        {calc.discountPct > 0
                          ? `-${calc.discountPct}% (-${formatSom(calc.discountAmount)})`
                          : '0%'}
                      </dd>
                    </div>
                    {calc.deliverySom > 0 && (
                      <div className="py-2 flex justify-between">
                        <dt className="text-slate-500">Доставка</dt>
                        <dd className="font-mono-tabular text-slate-900">
                          {formatSom(calc.deliverySom)}
                        </dd>
                      </div>
                    )}
                    <div className="pt-3 flex justify-between items-baseline">
                      <dt className="font-bold text-slate-900">Итого к оплате</dt>
                      <dd className="text-lg font-bold font-mono-tabular text-emerald-700">
                        {formatSom(calc.grandTotal)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="text-[11px] text-slate-500 border-t border-slate-200 pt-3">
                  Язык сообщения в чат подстроится автоматически ({chat.language === 'kg' ? 'Кыргызча' : 'Русский'}).
                </div>
              </div>
            </div>
          ) : (
            /* Printable Panurtex Branded Commercial Proposal (КП) */
            <div
              id="panurtex-printable-quote"
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
            >
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <PanurtexLogo />
                  <p className="text-xs text-slate-500 mt-1.5">
                    Мы печатаем эмоции, не вещи · г. Бишкек, ул. Ибраимова 115 · +996 700 264 555
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold text-slate-900">
                    Коммерческое предложение
                  </div>
                  <div className="text-xs font-mono-tabular text-slate-500 mt-0.5">
                    № {quoteNumber} · {new Date().toLocaleDateString('ru-RU')}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">Клиент</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {chat.customerName}
                  </div>
                  <div className="font-mono-tabular text-slate-600">{chat.phone}</div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500">Срок исполнения</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {method.turnaround}
                  </div>
                  <div className="text-slate-600">Оплата: наличные / безнал по договору</div>
                </div>
              </div>

              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-y border-slate-200 text-slate-500 text-left">
                    <th className="py-2.5 font-semibold">Наименование позиции</th>
                    <th className="py-2.5 font-semibold text-right">Кол-во</th>
                    <th className="py-2.5 font-semibold text-right">Цена/шт</th>
                    <th className="py-2.5 font-semibold text-right">Сумма</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-3 text-slate-900 font-medium">
                      {method.label}
                      {doubleSided ? ' (двустороннее нанесение)' : ''}
                      {blank.id !== 'none' ? ` + ${blank.label}` : ''}
                    </td>
                    <td className="py-3 text-right font-mono-tabular">{calc.safeQty} шт.</td>
                    <td className="py-3 text-right font-mono-tabular">
                      {formatSom(calc.finalUnit)}
                    </td>
                    <td className="py-3 text-right font-mono-tabular font-semibold">
                      {formatSom(calc.finalUnit * calc.safeQty)}
                    </td>
                  </tr>
                  {calc.deliverySom > 0 && (
                    <tr>
                      <td className="py-3 text-slate-900">Курьерская доставка по Бишкеку</td>
                      <td className="py-3 text-right font-mono-tabular">1</td>
                      <td className="py-3 text-right font-mono-tabular">
                        {formatSom(calc.deliverySom)}
                      </td>
                      <td className="py-3 text-right font-mono-tabular">
                        {formatSom(calc.deliverySom)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              <div className="flex justify-end border-t border-slate-200 pt-4">
                <div className="w-64 space-y-1.5 text-xs">
                  {calc.discountPct > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Оптовая скидка ({calc.discountPct}%)</span>
                      <span className="font-mono-tabular">-{formatSom(calc.discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold text-slate-900 pt-1">
                    <span>Итого:</span>
                    <span className="font-mono-tabular text-emerald-700">
                      {formatSom(calc.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setPreviewProposal(true);
              setTimeout(() => window.print(), 120);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Печать / Сохранить PDF
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Отмена
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={handleSendToChat}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors disabled:opacity-60"
            >
              {sending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Отправить расчёт в чат
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
