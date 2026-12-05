import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  ChatConversation,
  ExecutiveDigest,
  KnowledgeBase,
  LeadTemperature,
  OrderDetails,
  ProductionOrder,
} from '../src/types.ts';
import {
  generateExecutiveDigestWithClaude,
  generateFollowUpWithClaude,
  generatePanurtexReplyWithClaude,
} from './claude.ts';

function shouldUseClaude(provider: KnowledgeBase['guardrails']['aiProvider']): boolean {
  if (provider === 'gemini') return false;
  if (provider === 'claude') return true;
  return Boolean((process.env.ANTHROPIC_API_KEY || '').trim());
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('timeout');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 450 * Math.pow(2, attempt - 1)));
    }
  }
  throw lastErr;
}

function resolveThinkingLevel(mode: KnowledgeBase['guardrails']['aiSpeedMode']): ThinkingLevel {
  if (mode === 'accurate') return ThinkingLevel.HIGH;
  if (mode === 'balanced') return ThinkingLevel.MEDIUM;
  return ThinkingLevel.LOW;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface AssistantDecision {
  replyText: string;
  detectedLanguage: 'ru' | 'kg';
  leadTemp: LeadTemperature;
  leadReason: string;
  needsManager: boolean;
  escalationReason: string;
  attachedSampleIds: string[];
  providerUsed: 'claude' | 'gemini';
  orderDetails: OrderDetails;
}

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
]);

export async function transcribeVoiceMessage(
  base64Audio: string,
  mimeType: string
): Promise<string> {
  const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_AUDIO_MIMES.has(cleanMime)) {
    throw new Error(`Unsupported audio MIME type: ${cleanMime}`);
  }

  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: cleanMime,
            data: base64Audio,
          },
        },
        {
          text: 'Transcribe this customer voice message accurately. The speaker is speaking Kyrgyz or Russian (or a mix of both) to a textile printing company (Panurtex). Return ONLY the exact transcription text without commentary or quotes.',
        },
      ],
    },
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Could not recognize speech in the audio message.');
  }
  return text;
}

function buildSystemInstruction(kb: KnowledgeBase): string {
  const servicesBlock = kb.services
    .map(
      (s, i) =>
        `${i + 1}. ${s.category} — ${s.title}
   Цена: ${s.priceFrom} | Срок: ${s.turnaround} | Мин. тираж: ${s.minOrder}
   Требует расчёта менеджера: ${s.requiresManagerQuote ? 'ДА (назови ориентир/условия и отметь для менеджера)' : 'НЕТ (можно назвать базовую цену от)'}
   Описание: ${s.description}`
    )
    .join('\n\n');

  const samplesBlock = (kb.portfolioSamples ?? [])
    .map((s) => `- ID="${s.id}" | Категория: ${s.category} | ${s.title} (${s.caption})`)
    .join('\n');

  const g = kb.guardrails;

  return `Ты — официальный AI-ассистент компании "${g.companyName}" (${g.tagline}) в WhatsApp, Instagram Direct и Telegram.
Отвечай клиентам вежливо, кратко и естественно, как опытный менеджер в мессенджере (2–4 коротких предложения, без markdown-заголовков и звёздочек).

ПРАЙС И УСЛУГИ КОМПАНИИ:
${servicesBlock}

ГАЛЕРЕЯ ПРИМЕРОВ РАБОТ (для attachedSampleIds):
${samplesBlock || 'Нет примеров'}

АДРЕС И РЕЖИМ РАБОТЫ:
- Адрес: ${g.address}
- График: ${g.workingHours}
- Телефон: ${g.phone}
- Как прислать файл/макет: ${g.fileInstructions}

СТРОГИЕ ПРАВИЛА (ОБЯЗАТЕЛЬНО СОБЛЮДАЙ):
1. ЯЗЫК (${g.bilingualAutoDetect ? 'ВКЛ' : 'ВЫКЛ'}): Если клиент написал или сказал голосовое на кыргызском языке — отвечай на чистом, естественном кыргызском языке. Если на русском — отвечай на русском.
2. БЕЗ ВЫДУМОК (${g.noHallucinationRule ? 'ВКЛ' : 'ВЫКЛ'}): Никогда не выдумывай цены, скидки или сроки, которых нет в базе выше. Если чего-то не знаешь — честно скажи, что уточнишь у менеджера, и поставь needsManager = true.
3. МАКЕТЫ И ФАЙЛЫ (${g.neverEvaluateMockups ? 'ВКЛ' : 'ВЫКЛ'}): Ты НИКОГДА не оцениваешь качество дизайна/макета самостоятельно. Если клиент прислал файл/макет — поблагодари, сообщи что передал файл менеджеру на проверку перед печатью, и обязательно поставь needsManager = true и orderDetails.hasMockup = true.
4. НЕСТАНДАРТНЫЕ И КОРПОРАТИВНЫЕ ЗАКАЗЫ (${g.escalateNonStandardOrders ? 'ВКЛ' : 'ВЫКЛ'}): Для вышивки, корпоративных заказов, оптовых скидок, безналичного расчёта, КП или срочных запросов — дай базовую информацию, уточни детали и поставь needsManager = true.
5. АВТО-ПРИМЕРЫ РАБОТ (${g.autoSendPortfolioSamples ? 'ВКЛ' : 'ВЫКЛ'}): Если клиент спрашивает «как выглядит», «есть фото/примеры/үлгү/сүрөт» по DTF, вышивке, сублимации или флагам — добавь 1–2 подходящих ID из ГАЛЕРЕИ ПРИМЕРОВ РАБОТ в массив attachedSampleIds и упомяни, что прикрепил фото примера. Иначе верни пустой массив [].
6. СБОР ДЕТАЛЕЙ ЗАКАЗА (${g.collectOrderDetails ? 'ВКЛ' : 'ВЫКЛ'}): Мягко собирай и обновляй поля заказа: услуга (service), тираж/количество (quantity), желаемый срок (deadline).
7. СКОРИНГ ЛИДА (leadTemp):
   - "hot" (Горячий): крупный заказ (от 20+ шт.), корпоративный заказ, указан конкретный тираж или срок, клиент прислал макет или готов заказывать.
   - "warm" (Тёплый): спрашивает про конкретную услугу, цену, примеры, адрес или условия.
   - "cold" (Холодный): написал «спасибо, я подумаю», «пока не надо» или общий вопрос без намерения покупать.
8. СТИЛЬ: ${g.toneNotes}

Верни ответ строго в формате JSON по заданной схеме.`;
}

export async function generatePanurtexReply(
  chat: ChatConversation,
  kb: KnowledgeBase,
  latestEventNote?: string
): Promise<AssistantDecision> {
  const historyLines = chat.messages
    .slice(-14)
    .map((m) => {
      if (m.sender === 'customer') {
        if (m.kind === 'voice') {
          return `Клиент (голосовое сообщение): ${m.transcript || m.text}`;
        }
        if (m.kind === 'file') {
          return `Клиент (прикрепил файл макета "${m.fileName || 'макет'}"): ${m.text || 'Прислал файл макета'}`;
        }
        return `Клиент: ${m.text}`;
      }
      if (m.sender === 'ai') return `AI-ассистент: ${m.text}`;
      if (m.sender === 'manager') return `Менеджер: ${m.text}`;
      return `Событие: ${m.text}`;
    })
    .join('\n');

  const prompt = `Канал: ${chat.channel}. Текущая карточка заказа клиента "${chat.customerName}":
- Услуга: ${chat.orderDetails.service || 'Не указана'}
- Тираж: ${chat.orderDetails.quantity || 'Не указан'}
- Срок: ${chat.orderDetails.deadline || 'Не указан'}
- Макет получен: ${chat.orderDetails.hasMockup ? 'Да' : 'Нет'}
- Ориентир суммы: ${chat.orderDetails.estimatedSum || 'Не рассчитан'}
${latestEventNote ? `\nДополнительный контекст последнего сообщения: ${latestEventNote}\n` : ''}
История переписки:
${historyLines}

Сформируй следующий ответ клиенту, при необходимости приложи подходящие ID примеров работ, и обнови квалификацию лида и детали заказа.`;

  const systemInstruction = buildSystemInstruction(kb);

  if (shouldUseClaude(kb.guardrails.aiProvider)) {
    return await generatePanurtexReplyWithClaude(chat, kb, systemInstruction, prompt);
  }

  const ai = getAiClient();
  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel: resolveThinkingLevel(kb.guardrails.aiSpeedMode),
        },
        responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          replyText: {
            type: Type.STRING,
            description:
              'Готовый ответ клиенту на языке клиента (русский или кыргызский), 2-4 коротких предложения без markdown.',
          },
          detectedLanguage: {
            type: Type.STRING,
            description: 'Язык последнего сообщения клиента: "ru" или "kg".',
          },
          leadTemp: {
            type: Type.STRING,
            description: 'Оценка лида: "hot", "warm" или "cold".',
          },
          leadReason: {
            type: Type.STRING,
            description: 'Краткая причина оценки лида для менеджера на русском (5-12 слов).',
          },
          needsManager: {
            type: Type.BOOLEAN,
            description: 'true, если нужен менеджер.',
          },
          escalationReason: {
            type: Type.STRING,
            description: 'Если needsManager=true, короткая причина; иначе пустая строка.',
          },
          attachedSampleIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              'Список ID примеров работ из каталога (например ["sample-dtf"]), только если клиент просит фото/примеры или это уместно показать.',
          },
          orderDetails: {
            type: Type.OBJECT,
            properties: {
              service: { type: Type.STRING },
              quantity: { type: Type.STRING },
              deadline: { type: Type.STRING },
              hasMockup: { type: Type.BOOLEAN },
              estimatedSum: { type: Type.STRING },
            },
            required: ['service', 'quantity', 'deadline', 'hasMockup', 'estimatedSum'],
          },
        },
        required: [
          'replyText',
          'detectedLanguage',
          'leadTemp',
          'leadReason',
          'needsManager',
          'escalationReason',
          'attachedSampleIds',
          'orderDetails',
        ],
      },
    },
    })
  );

  const rawText = (response.text ?? '').trim();
  const parsed = JSON.parse(rawText) as AssistantDecision;

  const validTemp: LeadTemperature =
    parsed.leadTemp === 'hot' ||
    parsed.leadTemp === 'warm' ||
    parsed.leadTemp === 'cold'
      ? parsed.leadTemp
      : chat.leadTemp;

  const validLang: 'ru' | 'kg' = parsed.detectedLanguage === 'kg' ? 'kg' : 'ru';
  const validSampleIds = Array.isArray(parsed.attachedSampleIds)
    ? parsed.attachedSampleIds.filter((id) =>
        (kb.portfolioSamples ?? []).some((s) => s.id === id)
      )
    : [];

  return {
    replyText: parsed.replyText || 'Здравствуйте! Уточните, пожалуйста, детали вашего заказа.',
    detectedLanguage: validLang,
    leadTemp: validTemp,
    leadReason: parsed.leadReason || chat.leadReason,
    needsManager: Boolean(parsed.needsManager),
    escalationReason: parsed.needsManager
      ? parsed.escalationReason || 'Требуется подключение менеджера.'
      : '',
    attachedSampleIds: kb.guardrails.autoSendPortfolioSamples ? validSampleIds.slice(0, 2) : [],
    providerUsed: 'gemini',
    orderDetails: {
      service: parsed.orderDetails?.service || chat.orderDetails.service || 'Не указана',
      quantity: parsed.orderDetails?.quantity || chat.orderDetails.quantity || 'Не указан',
      deadline: parsed.orderDetails?.deadline || chat.orderDetails.deadline || 'Не указан',
      hasMockup: Boolean(parsed.orderDetails?.hasMockup || chat.orderDetails.hasMockup),
      estimatedSum:
        parsed.orderDetails?.estimatedSum ||
        chat.orderDetails.estimatedSum ||
        'По расчёту менеджера',
    },
  };
}

export async function generateFollowUpDraft(
  chat: ChatConversation,
  kb: KnowledgeBase
): Promise<string> {
  const lastMessages = chat.messages
    .slice(-8)
    .map((m) => `${m.sender}: ${m.text}`)
    .join('\n');

  const targetLangLabel = chat.language === 'kg' ? 'кыргызском' : 'русском';
  const prompt = `Клиент: ${chat.customerName}
Канал: ${chat.channel}
Услуга: ${chat.orderDetails.service}, Тираж: ${chat.orderDetails.quantity}, Макет получен: ${chat.orderDetails.hasMockup ? 'Да' : 'Нет'}
Статус лида: ${chat.leadTemp} (${chat.leadReason})
Последние сообщения:
${lastMessages}

Напиши короткое, тёплое, ненавязчивое follow-up сообщение (2–3 предложения, без markdown) на ${targetLangLabel} языке от имени менеджера ${kb.guardrails.companyName}, чтобы аккуратно вернуть клиента к заказу (например, предложить помочь с макетом, уточнить тираж или зафиксировать оптовую скидку/срок). Верни ТОЛЬКО текст сообщения.`;

  if (shouldUseClaude(kb.guardrails.aiProvider)) {
    return await generateFollowUpWithClaude(prompt, kb.guardrails.aiSpeedMode);
  }

  const ai = getAiClient();
  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  return (response.text ?? '').trim();
}

export async function generateExecutiveDigest(
  chats: ChatConversation[],
  orders: ProductionOrder[],
  uiLang: 'ru' | 'kg',
  aiProvider: KnowledgeBase['guardrails']['aiProvider'] = 'auto'
): Promise<ExecutiveDigest> {
  const chatSummaryLines = chats
    .map(
      (c) =>
        `- ${c.customerName} [${c.channel}] | Статус: ${c.status} | Темп: ${c.leadTemp} | Нужен менеджер: ${c.needsManager ? 'ДА' : 'нет'} | Follow-up: ${c.followUpNeeded ? 'ДА' : 'нет'} | Услуга: ${c.orderDetails.service} (${c.orderDetails.quantity}) | Сумма: ${c.dealAmountSom ? `${c.dealAmountSom} сом` : c.orderDetails.estimatedSum}`
    )
    .join('\n');

  const orderSummaryLines = orders
    .map(
      (o) =>
        `- ${o.orderNumber} ${o.customerName} | ${o.service} (${o.quantity}) | Этап: ${o.stage} | Срок: ${o.deadline} | Сумма: ${o.amountSom} сом | Уведомлён о готовности: ${o.notifiedReady ? 'Да' : 'Нет'}`
    )
    .join('\n');

  const langInstruction =
    uiLang === 'kg'
      ? 'Бардык жоопторду таза, ишкер кыргыз тилинде жаз.'
      : 'Напиши всю сводку на чётком деловом русском языке.';

  const digestPrompt = `Сформируй короткую управленческую сводку дня для директора текстильной типографии Panurtex на основе реальных данных ниже. ${langInstruction}

ДИАЛОГИ (WhatsApp / Instagram / Telegram):
${chatSummaryLines}

ЗАКАЗЫ В ЦЕХУ:
${orderSummaryLines}`;

  if (shouldUseClaude(aiProvider)) {
    return await generateExecutiveDigestWithClaude(digestPrompt, uiLang);
  }

  const ai = getAiClient();
  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: digestPrompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: {
            type: Type.STRING,
            description: 'Краткий итог дня в 2–3 конкретных предложениях с реальными цифрами.',
          },
          topService: {
            type: Type.STRING,
            description: 'Самая востребованная услуга сегодня (кратко, 2–5 слов).',
          },
          highlights: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3–4 ключевых факта по лидам, каналам и цеху.',
          },
          urgentActions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 конкретных приоритетных действия для менеджеров и цеха прямо сейчас.',
          },
        },
        required: ['summary', 'topService', 'highlights', 'urgentActions'],
      },
    },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    summary?: string;
    topService?: string;
    highlights?: string[];
    urgentActions?: string[];
  };

  return {
    generatedAt: new Date().toISOString(),
    language: uiLang,
    summary: parsed.summary || 'Сводка сформирована.',
    topService: parsed.topService || 'DTF-печать',
    highlights: Array.isArray(parsed.highlights) ? parsed.highlights.slice(0, 4) : [],
    urgentActions: Array.isArray(parsed.urgentActions) ? parsed.urgentActions.slice(0, 4) : [],
  };
}
