import type {
  ChatConversation,
  ExecutiveDigest,
  KnowledgeBase,
  LeadTemperature,
} from '../src/types.ts';
import type { AssistantDecision } from './gemini.ts';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';

function getAnthropicKey(): string {
  const key = (process.env.ANTHROPIC_API_KEY || '').trim();
  if (!key) {
    throw new Error(
      'ANTHROPIC_API_KEY не задан. Добавьте его в Settings → Secrets (без кавычек) и перезапустите.'
    );
  }
  return key;
}

function resolveClaudeModel(speedMode: KnowledgeBase['guardrails']['aiSpeedMode']): string {
  const envOverride = (process.env.ANTHROPIC_MODEL || '').trim();
  if (envOverride) return envOverride;
  if (speedMode === 'fast') return 'claude-haiku-4-5';
  return 'claude-sonnet-4-5';
}

async function callClaude(params: {
  model: string;
  system: string;
  userPrompt: string;
  maxTokens?: number;
}): Promise<string> {
  const apiKey = getAnthropicKey();
  let lastErr: unknown;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await fetch(ANTHROPIC_API_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: params.model,
          max_tokens: params.maxTokens ?? 1024,
          system: params.system,
          messages: [{ role: 'user', content: params.userPrompt }],
        }),
      });

      if (!resp.ok) {
        const errBody = await resp.text();
        const isRetryable = resp.status === 429 || resp.status === 529 || resp.status >= 500;
        if (isRetryable && attempt < 3) {
          await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt - 1)));
          continue;
        }
        if (resp.status === 401) {
          throw new Error(
            'Неверный ANTHROPIC_API_KEY (401). Проверьте ключ в Settings → Secrets.'
          );
        }
        throw new Error(`Claude API error (${resp.status}): ${errBody.slice(0, 240)}`);
      }

      const json = (await resp.json()) as {
        content?: Array<{ type: string; text?: string }>;
      };
      const textBlock = json.content?.find((b) => b.type === 'text')?.text ?? '';
      return textBlock.trim();
    } catch (err) {
      lastErr = err;
      if (attempt === 3) throw err;
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('401') || msg.includes('ANTHROPIC_API_KEY')) throw err;
      await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt - 1)));
    }
  }
  throw lastErr;
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) {
    throw new Error('Claude returned non-JSON response');
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
}

export async function generatePanurtexReplyWithClaude(
  chat: ChatConversation,
  kb: KnowledgeBase,
  systemInstruction: string,
  userPrompt: string
): Promise<AssistantDecision> {
  const model = resolveClaudeModel(kb.guardrails.aiSpeedMode);

  const jsonContract = `${systemInstruction}

ФОРМАТ ОТВЕТА: Верни СТРОГО валидный JSON-объект без пояснений и без markdown-блоков, со следующими ключами:
{
  "replyText": "Готовый ответ клиенту на языке клиента (ru или kg), 2-4 коротких предложения без markdown",
  "detectedLanguage": "ru" | "kg",
  "leadTemp": "hot" | "warm" | "cold",
  "leadReason": "Краткая причина оценки лида для менеджера на русском (5-12 слов)",
  "needsManager": true | false,
  "escalationReason": "Если needsManager=true — причина, иначе пустая строка",
  "attachedSampleIds": ["sample-dtf"],
  "orderDetails": {
    "service": "Услуга",
    "quantity": "Тираж или Не указан",
    "deadline": "Срок или Не указан",
    "hasMockup": true | false,
    "estimatedSum": "Ориентир суммы в сомах или По расчёту менеджера"
  }
}`;

  const raw = await callClaude({
    model,
    system: jsonContract,
    userPrompt,
    maxTokens: 1024,
  });

  const parsed = extractJsonObject(raw) as Partial<AssistantDecision>;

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
    replyText:
      typeof parsed.replyText === 'string' && parsed.replyText.trim()
        ? parsed.replyText.trim()
        : 'Здравствуйте! Уточните, пожалуйста, детали вашего заказа.',
    detectedLanguage: validLang,
    leadTemp: validTemp,
    leadReason:
      typeof parsed.leadReason === 'string' && parsed.leadReason.trim()
        ? parsed.leadReason.trim()
        : chat.leadReason,
    needsManager: Boolean(parsed.needsManager),
    escalationReason: parsed.needsManager
      ? String(parsed.escalationReason || 'Требуется подключение менеджера.')
      : '',
    attachedSampleIds: kb.guardrails.autoSendPortfolioSamples
      ? validSampleIds.slice(0, 2)
      : [],
    providerUsed: 'claude',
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

export async function generateFollowUpWithClaude(
  prompt: string,
  speedMode: KnowledgeBase['guardrails']['aiSpeedMode']
): Promise<string> {
  const model = resolveClaudeModel(speedMode);
  return await callClaude({
    model,
    system:
      'Ты опытный, вежливый менеджер компании Panurtex. Верни только готовый текст короткого сообщения для клиента без кавычек и без комментариев.',
    userPrompt: prompt,
    maxTokens: 320,
  });
}

export async function generateExecutiveDigestWithClaude(
  prompt: string,
  uiLang: 'ru' | 'kg'
): Promise<ExecutiveDigest> {
  const raw = await callClaude({
    model: (process.env.ANTHROPIC_MODEL || '').trim() || 'claude-sonnet-4-5',
    system: `Ты аналитик продаж для директора компании Panurtex. Верни СТРОГО валидный JSON без markdown с полями:
{
  "summary": "2-3 предложения с реальными цифрами",
  "topService": "Самая популярная услуга",
  "highlights": ["3-4 ключевых наблюдения"],
  "urgentActions": ["3 приоритетных действия"]
}`,
    userPrompt: prompt,
    maxTokens: 900,
  });

  const parsed = extractJsonObject(raw) as {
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
