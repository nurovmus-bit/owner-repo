import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  getChatById,
  getChatByPhone,
  getChats,
  getKnowledgeBase,
  getOrderByChatId,
  getOrderById,
  getOrders,
  nextOrderNumber,
  saveKnowledgeBase,
  upsertChat,
  upsertOrder,
} from './server/store.ts';
import {
  generateExecutiveDigest,
  generateFollowUpDraft,
  generatePanurtexReply,
  transcribeVoiceMessage,
} from './server/gemini.ts';
import type {
  ChatChannel,
  ChatConversation,
  ChatMessage,
  IntegrationStatus,
  KnowledgeBase,
  PortfolioSample,
  ProductionOrder,
  ProductionStage,
} from './src/types.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(
  express.json({
    limit: '12mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);

const sseClients = new Set<Response>();

function broadcastUpdate(eventType: string, payload: unknown): void {
  const data = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(data);
    } catch {
      sseClients.delete(client);
    }
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(5).toString('hex')}`;
}

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyMetaSignature(req: Request): boolean {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) return true;
  const signatureHeader = String(req.headers['x-hub-signature-256'] ?? '');
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!rawBody || !signatureHeader.startsWith('sha256=')) return false;
  const expectedSig =
    'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  return safeTimingEqual(signatureHeader, expectedSig);
}

// Dispatch outbound reply to WhatsApp Cloud API or Telegram Bot API when configured
async function dispatchExternalReply(chat: ChatConversation, text: string): Promise<boolean> {
  if (chat.channel === 'whatsapp') {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!token || !phoneNumberId || !/^\d{5,25}$/.test(phoneNumberId)) return false;
    const cleanRecipient = chat.phone.replace(/[^\d]/g, '');
    if (!cleanRecipient) return false;

    const resp = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cleanRecipient,
        type: 'text',
        text: { body: text },
      }),
    });
    return resp.ok;
  }

  if (chat.channel === 'telegram' && chat.externalChatId) {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken || !/^\d+:[a-zA-Z0-9_-]+$/.test(botToken)) return false;
    if (!/^-?\d{3,25}$/.test(chat.externalChatId)) return false;

    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat.externalChatId,
        text,
      }),
    });
    return resp.ok;
  }

  return false;
}

async function downloadWhatsAppMedia(
  mediaId: string
): Promise<{ base64: string; mimeType: string } | null> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token || !/^[a-zA-Z0-9_-]{5,120}$/.test(mediaId)) return null;

  const metaResp = await fetch(`https://graph.facebook.com/v21.0/${mediaId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!metaResp.ok) return null;
  const metaJson = (await metaResp.json()) as { url?: string; mime_type?: string };
  if (!metaJson.url) return null;

  const parsedUrl = new URL(metaJson.url);
  if (
    parsedUrl.protocol !== 'https:' ||
    (!parsedUrl.hostname.endsWith('.fbsbx.com') &&
      !parsedUrl.hostname.endsWith('.facebook.com') &&
      !parsedUrl.hostname.endsWith('.whatsapp.net'))
  ) {
    return null;
  }

  const fileResp = await fetch(parsedUrl.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!fileResp.ok) return null;
  const arrayBuf = await fileResp.arrayBuffer();
  return {
    base64: Buffer.from(arrayBuf).toString('base64'),
    mimeType: metaJson.mime_type || 'audio/ogg',
  };
}

async function processIncomingCustomerMessage(
  chat: ChatConversation,
  message: ChatMessage,
  eventNote?: string,
  dispatchExternally = false
): Promise<{ chat: ChatConversation; aiError?: string }> {
  chat.messages.push(message);
  chat.updatedAt = message.timestamp;
  chat.unreadCount = (chat.unreadCount || 0) + 1;
  chat.followUpNeeded = false;

  if (message.kind === 'file') {
    chat.orderDetails.hasMockup = true;
  }

  upsertChat(chat);
  broadcastUpdate('chats', getChats());

  if (!chat.aiActive) {
    return { chat };
  }

  const startedAt = Date.now();
  try {
    const kb = getKnowledgeBase();
    const decision = await generatePanurtexReply(chat, kb, eventNote);
    const elapsedMs = Date.now() - startedAt;

    const attachedSamples: PortfolioSample[] = decision.attachedSampleIds
      .map((id) => (kb.portfolioSamples ?? []).find((s) => s.id === id))
      .filter((s): s is PortfolioSample => Boolean(s));

    const aiMessage: ChatMessage = {
      id: makeId('msg'),
      sender: 'ai',
      senderName: decision.providerUsed === 'claude' ? 'AI (Claude)' : 'AI (Gemini)',
      kind: 'text',
      text: decision.replyText,
      attachedSamples: attachedSamples.length > 0 ? attachedSamples : undefined,
      timestamp: new Date().toISOString(),
      responseTimeMs: elapsedMs,
    };

    chat.messages.push(aiMessage);
    chat.language = decision.detectedLanguage;
    chat.leadTemp = decision.leadTemp;
    chat.leadReason = decision.leadReason;
    chat.needsManager =
      decision.needsManager || (message.kind === 'file' && kb.guardrails.neverEvaluateMockups);
    chat.escalationReason =
      decision.escalationReason ||
      (chat.needsManager ? 'Клиент прислал макет — требуется проверка менеджером.' : '');
    chat.orderDetails = decision.orderDetails;
    chat.followUpNeeded = decision.leadTemp === 'cold' || !decision.orderDetails.hasMockup;
    chat.updatedAt = aiMessage.timestamp;

    upsertChat(chat);
    broadcastUpdate('chats', getChats());

    if (dispatchExternally) {
      await dispatchExternalReply(chat, decision.replyText);
    }

    return { chat };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Ошибка AI-ассистента';
    console.error('[gemini] Reply failed:', errMsg);
    return { chat, aiError: errMsg };
  }
}

// ============================================================================
// REAL-TIME SSE STREAM
// ============================================================================
app.get('/api/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: {"ok":true}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

// ============================================================================
// CHATS, FOLLOW-UPS & QUOTES API
// ============================================================================
app.get('/api/chats', (_req: Request, res: Response) => {
  res.json({ chats: getChats() });
});

app.post('/api/chats/new', (req: Request, res: Response) => {
  const { customerName, phone, channel } = req.body ?? {};
  const validChannel: ChatChannel =
    channel === 'whatsapp' || channel === 'instagram' || channel === 'telegram'
      ? channel
      : 'simulator';

  const cleanName =
    typeof customerName === 'string' && customerName.trim().length > 0
      ? customerName.trim().slice(0, 80)
      : 'Новый клиент (Тест)';
  const cleanPhone =
    typeof phone === 'string' && phone.trim().length > 0
      ? phone.trim().slice(0, 32)
      : `+996 700 ${Math.floor(100 + Math.random() * 899)} ${Math.floor(100 + Math.random() * 899)}`;

  const chat: ChatConversation = {
    id: makeId('chat'),
    customerName: cleanName,
    phone: cleanPhone,
    channel: validChannel,
    language: 'ru',
    leadTemp: 'warm',
    leadReason: 'Новый диалог — ассистент собирает детали заказа.',
    needsManager: false,
    escalationReason: '',
    aiActive: true,
    assignedManager: null,
    status: 'open',
    dealAmountSom: null,
    unreadCount: 0,
    followUpNeeded: false,
    orderDetails: {
      service: 'Не указана',
      quantity: 'Не указан',
      deadline: 'Не указан',
      hasMockup: false,
      estimatedSum: 'Не рассчитан',
    },
    messages: [],
    updatedAt: new Date().toISOString(),
  };

  upsertChat(chat);
  broadcastUpdate('chats', getChats());
  res.status(201).json({ chat });
});

app.post('/api/chats/:id/customer-message', async (req: Request, res: Response) => {
  const chat = getChatById(req.params.id);
  if (!chat) {
    res.status(404).json({ error: 'Чат не найден' });
    return;
  }

  const { kind, text, audioBase64, audioMimeType, audioDurationSec, fileName, fileSize } =
    req.body ?? {};

  const msgKind = kind === 'voice' || kind === 'file' ? kind : 'text';

  let finalText = typeof text === 'string' ? text.trim().slice(0, 2000) : '';
  let transcript: string | undefined;
  let audioDataUrl: string | undefined;
  let eventNote: string | undefined;

  if (msgKind === 'voice') {
    if (typeof audioBase64 === 'string' && audioBase64.length > 0) {
      if (audioBase64.length > 10 * 1024 * 1024) {
        res.status(413).json({ error: 'Аудиофайл слишком большой (макс. 10 МБ)' });
        return;
      }
      const mime = typeof audioMimeType === 'string' ? audioMimeType : 'audio/webm';
      try {
        transcript = await transcribeVoiceMessage(audioBase64, mime);
        finalText = transcript;
        audioDataUrl = `data:${mime.split(';')[0]};base64,${audioBase64}`;
        eventNote = 'Клиент отправил голосовое сообщение, которое было автоматически расшифровано.';
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : 'Не удалось распознать голосовое сообщение';
        res.status(502).json({ error: errMsg });
        return;
      }
    } else if (finalText) {
      transcript = finalText;
      eventNote = 'Клиент отправил голосовое сообщение.';
    } else {
      res.status(400).json({ error: 'Пустое голосовое сообщение' });
      return;
    }
  } else if (msgKind === 'file') {
    const safeFileName =
      typeof fileName === 'string' && fileName.trim()
        ? fileName.trim().slice(0, 120)
        : 'maket_logo.pdf';
    finalText = finalText || `Отправил файл макета: ${safeFileName}`;
    eventNote = `Клиент прикрепил файл дизайна/макета (${safeFileName}). Напоминание: ты не оцениваешь макеты, поблагодари и передай менеджеру (needsManager=true).`;
  } else if (!finalText) {
    res.status(400).json({ error: 'Введите текст сообщения' });
    return;
  }

  const customerMsg: ChatMessage = {
    id: makeId('msg'),
    sender: 'customer',
    kind: msgKind,
    text: finalText,
    transcript,
    audioDurationSec:
      typeof audioDurationSec === 'number' && audioDurationSec > 0
        ? Math.min(Math.round(audioDurationSec), 300)
        : msgKind === 'voice'
        ? 6
        : undefined,
    audioDataUrl,
    fileName:
      msgKind === 'file'
        ? typeof fileName === 'string' && fileName.trim()
          ? fileName.trim().slice(0, 120)
          : 'maket_logo.pdf'
        : undefined,
    fileSize:
      msgKind === 'file' && typeof fileSize === 'string' ? fileSize.slice(0, 32) : undefined,
    timestamp: new Date().toISOString(),
  };

  const result = await processIncomingCustomerMessage(chat, customerMsg, eventNote, false);
  if (result.aiError) {
    res.status(502).json({ chat: result.chat, error: result.aiError });
    return;
  }
  res.json({ chat: result.chat });
});

app.post('/api/chats/:id/manager-message', async (req: Request, res: Response) => {
  const chat = getChatById(req.params.id);
  if (!chat) {
    res.status(404).json({ error: 'Чат не найден' });
    return;
  }

  const { text, managerName, kind, sampleIds, orderDetailsPatch } = req.body ?? {};
  const cleanText = typeof text === 'string' ? text.trim().slice(0, 2500) : '';
  const kb = getKnowledgeBase();
  const attachedSamples: PortfolioSample[] = Array.isArray(sampleIds)
    ? sampleIds
        .map((id: unknown) =>
          (kb.portfolioSamples ?? []).find((s) => s.id === String(id))
        )
        .filter((s): s is PortfolioSample => Boolean(s))
    : [];

  if (!cleanText && attachedSamples.length === 0) {
    res.status(400).json({ error: 'Введите текст ответа или выберите пример работы' });
    return;
  }

  const managerLabel =
    typeof managerName === 'string' && managerName.trim()
      ? managerName.trim().slice(0, 50)
      : 'Менеджер Panurtex';

  chat.aiActive = false;
  chat.needsManager = false;
  chat.escalationReason = '';
  chat.assignedManager = managerLabel;
  chat.unreadCount = 0;
  chat.followUpNeeded = false;

  if (orderDetailsPatch && typeof orderDetailsPatch === 'object') {
    chat.orderDetails = {
      ...chat.orderDetails,
      ...(typeof orderDetailsPatch.service === 'string'
        ? { service: orderDetailsPatch.service.slice(0, 120) }
        : {}),
      ...(typeof orderDetailsPatch.quantity === 'string'
        ? { quantity: orderDetailsPatch.quantity.slice(0, 60) }
        : {}),
      ...(typeof orderDetailsPatch.estimatedSum === 'string'
        ? { estimatedSum: orderDetailsPatch.estimatedSum.slice(0, 80) }
        : {}),
    };
  }

  const msg: ChatMessage = {
    id: makeId('msg'),
    sender: 'manager',
    senderName: managerLabel,
    kind: kind === 'quote' ? 'quote' : 'text',
    text: cleanText || 'Прикрепляю примеры наших готовых работ:',
    attachedSamples: attachedSamples.length > 0 ? attachedSamples : undefined,
    timestamp: new Date().toISOString(),
  };

  chat.messages.push(msg);
  chat.updatedAt = msg.timestamp;
  upsertChat(chat);
  broadcastUpdate('chats', getChats());

  const deliveredExternally = await dispatchExternalReply(chat, msg.text);
  res.json({ chat, deliveredExternally });
});

app.post('/api/chats/:id/followup', async (req: Request, res: Response) => {
  const chat = getChatById(req.params.id);
  if (!chat) {
    res.status(404).json({ error: 'Чат не найден' });
    return;
  }
  try {
    const kb = getKnowledgeBase();
    const draft = await generateFollowUpDraft(chat, kb);
    res.json({ draft });
  } catch (err) {
    res
      .status(502)
      .json({ error: err instanceof Error ? err.message : 'Не удалось создать follow-up' });
  }
});

app.patch('/api/chats/:id', (req: Request, res: Response) => {
  const chat = getChatById(req.params.id);
  if (!chat) {
    res.status(404).json({ error: 'Чат не найден' });
    return;
  }

  const {
    aiActive,
    needsManager,
    assignedManager,
    leadTemp,
    status,
    dealAmountSom,
    unreadCount,
    followUpNeeded,
    orderDetails,
    logSystemText,
  } = req.body ?? {};

  const wasWon = chat.status === 'won';

  if (typeof aiActive === 'boolean') {
    chat.aiActive = aiActive;
    if (!aiActive) {
      chat.needsManager = false;
      chat.escalationReason = '';
      if (!chat.assignedManager) chat.assignedManager = 'Менеджер Panurtex';
    }
  }
  if (typeof needsManager === 'boolean') {
    chat.needsManager = needsManager;
    if (!needsManager) chat.escalationReason = '';
  }
  if (assignedManager === null || typeof assignedManager === 'string') {
    chat.assignedManager = assignedManager ? assignedManager.slice(0, 60) : null;
  }
  if (leadTemp === 'hot' || leadTemp === 'warm' || leadTemp === 'cold') {
    chat.leadTemp = leadTemp;
  }
  if (status === 'open' || status === 'won' || status === 'archived') {
    chat.status = status;
  }
  if (typeof dealAmountSom === 'number' && Number.isFinite(dealAmountSom) && dealAmountSom >= 0) {
    chat.dealAmountSom = Math.round(dealAmountSom);
  }
  if (typeof unreadCount === 'number' && unreadCount >= 0) {
    chat.unreadCount = Math.round(unreadCount);
  }
  if (typeof followUpNeeded === 'boolean') {
    chat.followUpNeeded = followUpNeeded;
  }

  if (orderDetails && typeof orderDetails === 'object') {
    chat.orderDetails = {
      service:
        typeof orderDetails.service === 'string'
          ? orderDetails.service.slice(0, 120)
          : chat.orderDetails.service,
      quantity:
        typeof orderDetails.quantity === 'string'
          ? orderDetails.quantity.slice(0, 60)
          : chat.orderDetails.quantity,
      deadline:
        typeof orderDetails.deadline === 'string'
          ? orderDetails.deadline.slice(0, 80)
          : chat.orderDetails.deadline,
      hasMockup:
        typeof orderDetails.hasMockup === 'boolean'
          ? orderDetails.hasMockup
          : chat.orderDetails.hasMockup,
      estimatedSum:
        typeof orderDetails.estimatedSum === 'string'
          ? orderDetails.estimatedSum.slice(0, 80)
          : chat.orderDetails.estimatedSum,
    };
  }

  if (typeof logSystemText === 'string' && logSystemText.trim()) {
    const sysMsg: ChatMessage = {
      id: makeId('sys'),
      sender: 'system',
      kind: logSystemText.includes('Звонок') ? 'call' : 'text',
      text: logSystemText.trim().slice(0, 240),
      timestamp: new Date().toISOString(),
    };
    chat.messages.push(sysMsg);
    chat.updatedAt = sysMsg.timestamp;
  }

  // Automatically push Won deal straight onto the Workshop Production Board
  let createdOrder: ProductionOrder | null = null;
  if (chat.status === 'won' && !wasWon && !getOrderByChatId(chat.id)) {
    const fileMsg = [...chat.messages].reverse().find((m) => m.kind === 'file');
    const nowIso = new Date().toISOString();
    createdOrder = upsertOrder({
      id: makeId('ord'),
      orderNumber: nextOrderNumber(),
      chatId: chat.id,
      customerName: chat.customerName,
      phone: chat.phone,
      channel: chat.channel,
      language: chat.language,
      service: chat.orderDetails.service || 'Текстильная печать',
      quantity: chat.orderDetails.quantity || 'По согласованию',
      deadline: chat.orderDetails.deadline || '1–3 рабочих дня',
      amountSom: chat.dealAmountSom || 0,
      mockupFile: fileMsg?.fileName || (chat.orderDetails.hasMockup ? 'Макет в чате' : 'Ожидается макет'),
      stage: chat.orderDetails.hasMockup ? 'printing' : 'mockup',
      notes: chat.leadReason || '',
      notifiedReady: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    broadcastUpdate('orders', getOrders());
  }

  upsertChat(chat);
  broadcastUpdate('chats', getChats());
  res.json({ chat, createdOrder });
});

// ============================================================================
// PRODUCTION BOARD (WORKSHOP ORDERS) API
// ============================================================================
app.get('/api/orders', (_req: Request, res: Response) => {
  res.json({ orders: getOrders() });
});

app.post('/api/orders', (req: Request, res: Response) => {
  const { customerName, phone, service, quantity, deadline, amountSom, mockupFile, notes, language } =
    req.body ?? {};
  const cleanName = typeof customerName === 'string' ? customerName.trim().slice(0, 80) : '';
  if (!cleanName) {
    res.status(400).json({ error: 'Укажите имя клиента или компанию' });
    return;
  }
  const nowIso = new Date().toISOString();
  const order: ProductionOrder = {
    id: makeId('ord'),
    orderNumber: nextOrderNumber(),
    chatId: null,
    customerName: cleanName,
    phone: typeof phone === 'string' && phone.trim() ? phone.trim().slice(0, 40) : '+996 700 000 000',
    channel: 'whatsapp',
    language: language === 'kg' ? 'kg' : 'ru',
    service: typeof service === 'string' && service.trim() ? service.trim().slice(0, 120) : 'DTF-печать',
    quantity: typeof quantity === 'string' && quantity.trim() ? quantity.trim().slice(0, 60) : '50 шт.',
    deadline: typeof deadline === 'string' && deadline.trim() ? deadline.trim().slice(0, 60) : '2–3 дня',
    amountSom: typeof amountSom === 'number' && Number.isFinite(amountSom) ? Math.max(0, Math.round(amountSom)) : 0,
    mockupFile: typeof mockupFile === 'string' && mockupFile.trim() ? mockupFile.trim().slice(0, 120) : 'Макет согласован',
    stage: 'mockup',
    notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
    notifiedReady: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  upsertOrder(order);
  broadcastUpdate('orders', getOrders());
  res.status(201).json({ order });
});

app.patch('/api/orders/:id', (req: Request, res: Response) => {
  const order = getOrderById(req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Заказ не найден' });
    return;
  }
  const { stage, deadline, notes, mockupFile, amountSom } = req.body ?? {};
  const validStages: ProductionStage[] = ['mockup', 'printing', 'ready', 'delivered'];
  if (typeof stage === 'string' && validStages.includes(stage as ProductionStage)) {
    order.stage = stage as ProductionStage;
  }
  if (typeof deadline === 'string') order.deadline = deadline.slice(0, 80);
  if (typeof notes === 'string') order.notes = notes.slice(0, 400);
  if (typeof mockupFile === 'string') order.mockupFile = mockupFile.slice(0, 120);
  if (typeof amountSom === 'number' && Number.isFinite(amountSom) && amountSom >= 0) {
    order.amountSom = Math.round(amountSom);
  }
  order.updatedAt = new Date().toISOString();
  upsertOrder(order);
  broadcastUpdate('orders', getOrders());
  res.json({ order });
});

app.post('/api/orders/:id/notify-ready', async (req: Request, res: Response) => {
  const order = getOrderById(req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Заказ не найден' });
    return;
  }
  const kb = getKnowledgeBase();
  const readyText =
    order.language === 'kg'
      ? `Саламатсызбы, ${order.customerName}! Сиздин ${order.orderNumber} буйрутмаңыз (${order.service}, ${order.quantity}) даяр болду! Өзүңүз алып кетесизби (${kb.guardrails.address}) же курьер аркылуу жеткирип берелиби?`
      : `Здравствуйте, ${order.customerName}! Ваш заказ ${order.orderNumber} (${order.service}, ${order.quantity}) готов к выдаче! Заберёте самовывозом (${kb.guardrails.address}) или оформить доставку курьером?`;

  order.stage = 'ready';
  order.notifiedReady = true;
  order.updatedAt = new Date().toISOString();
  upsertOrder(order);
  broadcastUpdate('orders', getOrders());

  let updatedChat: ChatConversation | null = null;
  if (order.chatId) {
    const chat = getChatById(order.chatId);
    if (chat) {
      const msg: ChatMessage = {
        id: makeId('msg'),
        sender: 'manager',
        senderName: 'Цех Panurtex',
        kind: 'text',
        text: readyText,
        timestamp: new Date().toISOString(),
      };
      chat.messages.push(msg);
      chat.updatedAt = msg.timestamp;
      upsertChat(chat);
      broadcastUpdate('chats', getChats());
      await dispatchExternalReply(chat, readyText);
      updatedChat = chat;
    }
  }

  res.json({ order, chat: updatedChat, sentText: readyText });
});

// ============================================================================
// EXECUTIVE DAILY DIGEST API
// ============================================================================
app.post('/api/analytics/digest', async (req: Request, res: Response) => {
  const uiLang = req.body?.lang === 'kg' ? 'kg' : 'ru';
  try {
    const kb = getKnowledgeBase();
    const digest = await generateExecutiveDigest(
      getChats(),
      getOrders(),
      uiLang,
      kb.guardrails.aiProvider
    );
    res.json({ digest });
  } catch (err) {
    res
      .status(502)
      .json({ error: err instanceof Error ? err.message : 'Не удалось сформировать сводку' });
  }
});

// ============================================================================
// KNOWLEDGE BASE, PRICES & PORTFOLIO SAMPLES API
// ============================================================================
app.get('/api/knowledge', (_req: Request, res: Response) => {
  res.json({ knowledge: getKnowledgeBase() });
});

app.put('/api/knowledge', (req: Request, res: Response) => {
  const payload = req.body as Partial<KnowledgeBase>;
  if (!payload || !Array.isArray(payload.services) || !payload.guardrails) {
    res.status(400).json({ error: 'Некорректная структура базы знаний' });
    return;
  }

  const current = getKnowledgeBase();
  const sanitizedServices = payload.services.slice(0, 30).map((s, idx) => ({
    id: typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 40) : `svc-${idx + 1}`,
    category: String(s.category ?? '').trim().slice(0, 60) || 'Услуга',
    title: String(s.title ?? '').trim().slice(0, 120) || 'Новая услуга',
    priceFrom: String(s.priceFrom ?? '').trim().slice(0, 60) || 'по запросу',
    turnaround: String(s.turnaround ?? '').trim().slice(0, 60) || '1–3 дня',
    minOrder: String(s.minOrder ?? '').trim().slice(0, 60) || 'от 1 шт.',
    description: String(s.description ?? '').trim().slice(0, 600),
    requiresManagerQuote: Boolean(s.requiresManagerQuote),
  }));

  const sanitizedSamples = Array.isArray(payload.portfolioSamples)
    ? payload.portfolioSamples.slice(0, 20).map((p, idx) => ({
        id: typeof p.id === 'string' && p.id.trim() ? p.id.trim().slice(0, 40) : `sample-${idx + 1}`,
        category: String(p.category ?? '').trim().slice(0, 60) || 'Портфолио',
        title: String(p.title ?? '').trim().slice(0, 120) || 'Пример работы',
        caption: String(p.caption ?? '').trim().slice(0, 240),
        imageUrl:
          typeof p.imageUrl === 'string' &&
          (p.imageUrl.startsWith('/src/assets/images/') || p.imageUrl.startsWith('/assets/'))
            ? p.imageUrl
            : current.portfolioSamples[0]?.imageUrl || '',
      }))
    : current.portfolioSamples;

  const g = payload.guardrails;
  const updated = saveKnowledgeBase({
    services: sanitizedServices,
    portfolioSamples: sanitizedSamples,
    guardrails: {
      companyName: String(g.companyName ?? current.guardrails.companyName).trim().slice(0, 80),
      tagline: String(g.tagline ?? current.guardrails.tagline).trim().slice(0, 140),
      address: String(g.address ?? current.guardrails.address).trim().slice(0, 220),
      workingHours: String(g.workingHours ?? current.guardrails.workingHours).trim().slice(0, 160),
      phone: String(g.phone ?? current.guardrails.phone).trim().slice(0, 40),
      fileInstructions: String(g.fileInstructions ?? current.guardrails.fileInstructions)
        .trim()
        .slice(0, 400),
      noHallucinationRule: Boolean(g.noHallucinationRule),
      neverEvaluateMockups: Boolean(g.neverEvaluateMockups),
      escalateNonStandardOrders: Boolean(g.escalateNonStandardOrders),
      bilingualAutoDetect: Boolean(g.bilingualAutoDetect),
      collectOrderDetails: Boolean(g.collectOrderDetails),
      autoSendPortfolioSamples: Boolean(g.autoSendPortfolioSamples),
      aiProvider:
        g.aiProvider === 'claude' || g.aiProvider === 'gemini' ? g.aiProvider : 'auto',
      aiSpeedMode:
        g.aiSpeedMode === 'balanced' || g.aiSpeedMode === 'accurate' ? g.aiSpeedMode : 'fast',
      toneNotes: String(g.toneNotes ?? current.guardrails.toneNotes).trim().slice(0, 500),
    },
    updatedAt: new Date().toISOString(),
  });

  broadcastUpdate('knowledge', updated);
  res.json({ knowledge: updated });
});

// ============================================================================
// MULTI-CHANNEL WEBHOOKS (WHATSAPP + INSTAGRAM DIRECT + TELEGRAM BOT)
// ============================================================================
function handleMetaWebhookVerify(req: Request, res: Response): void {
  const mode = String(req.query['hub.mode'] ?? '');
  const token = String(req.query['hub.verify_token'] ?? '');
  const challenge = String(req.query['hub.challenge'] ?? '');
  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN || '';

  if (mode === 'subscribe' && expectedToken && safeTimingEqual(token, expectedToken)) {
    res.status(200).type('text/plain').send(challenge);
    return;
  }
  res.status(403).type('text/plain').send('Forbidden');
}

app.get('/api/webhook/whatsapp', handleMetaWebhookVerify);
app.get('/api/webhook/instagram', handleMetaWebhookVerify);

app.post('/api/webhook/whatsapp', async (req: Request, res: Response) => {
  if (!verifyMetaSignature(req)) {
    res.status(401).json({ error: 'Invalid webhook signature' });
    return;
  }

  try {
    const entry = req.body?.entry?.[0];
    const change = entry?.changes?.[0]?.value;
    const incomingMsg = change?.messages?.[0];
    const contact = change?.contacts?.[0];

    if (!incomingMsg) {
      res.status(200).json({ received: true, ignored: true });
      return;
    }

    const fromPhone = `+${String(incomingMsg.from || '').replace(/[^\d]/g, '')}`;
    const customerName = String(contact?.profile?.name || fromPhone).slice(0, 80);

    let chat = getChatByPhone(fromPhone);
    if (!chat) {
      chat = {
        id: makeId('chat'),
        customerName,
        phone: fromPhone,
        channel: 'whatsapp',
        language: 'ru',
        leadTemp: 'warm',
        leadReason: 'Новое обращение из WhatsApp Cloud API.',
        needsManager: false,
        escalationReason: '',
        aiActive: true,
        assignedManager: null,
        status: 'open',
        dealAmountSom: null,
        unreadCount: 0,
        followUpNeeded: false,
        orderDetails: {
          service: 'Не указана',
          quantity: 'Не указан',
          deadline: 'Не указан',
          hasMockup: false,
          estimatedSum: 'Не рассчитан',
        },
        messages: [],
        updatedAt: new Date().toISOString(),
      };
    }

    let msgKind: ChatMessage['kind'] = 'text';
    let text = '';
    let transcript: string | undefined;
    let fileName: string | undefined;
    let eventNote: string | undefined;

    if (incomingMsg.type === 'text') {
      text = String(incomingMsg.text?.body ?? '').slice(0, 2000);
    } else if (incomingMsg.type === 'audio' && incomingMsg.audio?.id) {
      msgKind = 'voice';
      const media = await downloadWhatsAppMedia(String(incomingMsg.audio.id));
      if (media) {
        transcript = await transcribeVoiceMessage(media.base64, media.mimeType);
        text = transcript;
        eventNote = 'Клиент прислал голосовое сообщение в WhatsApp.';
      } else {
        text = '[Голосовое сообщение — не удалось загрузить медиафайл]';
      }
    } else if (incomingMsg.type === 'document' || incomingMsg.type === 'image') {
      msgKind = 'file';
      fileName = String(
        incomingMsg.document?.filename ||
          (incomingMsg.type === 'image' ? 'client_image.jpg' : 'client_file')
      ).slice(0, 120);
      text = String(
        incomingMsg.document?.caption || incomingMsg.image?.caption || `Прислан файл: ${fileName}`
      ).slice(0, 500);
      eventNote = `Клиент прислал файл/изображение (${fileName}) в WhatsApp. Передай менеджеру на проверку.`;
    } else {
      text = `[Сообщение типа: ${String(incomingMsg.type || 'unknown')}]`;
    }

    const msg: ChatMessage = {
      id: makeId('wa'),
      sender: 'customer',
      kind: msgKind,
      text,
      transcript,
      fileName,
      timestamp: new Date().toISOString(),
    };

    const result = await processIncomingCustomerMessage(chat, msg, eventNote, true);
    res.status(200).json({
      received: true,
      chatId: result.chat.id,
      aiReplied: !result.aiError && result.chat.aiActive,
      error: result.aiError,
    });
  } catch (err) {
    console.error('[webhook/whatsapp] Processing error:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

app.post('/api/webhook/instagram', async (req: Request, res: Response) => {
  if (!verifyMetaSignature(req)) {
    res.status(401).json({ error: 'Invalid webhook signature' });
    return;
  }
  try {
    const messaging = req.body?.entry?.[0]?.messaging?.[0];
    const senderId = String(messaging?.sender?.id || '').replace(/[^\w-]/g, '');
    const text = String(messaging?.message?.text || '').trim().slice(0, 2000);
    if (!senderId || !text) {
      res.status(200).json({ received: true, ignored: true });
      return;
    }

    const handle = `@ig_${senderId.slice(-6)}`;
    let chat = getChatByPhone(handle);
    if (!chat) {
      chat = {
        id: makeId('chat'),
        customerName: `Instagram ${handle}`,
        phone: handle,
        channel: 'instagram',
        externalChatId: senderId,
        language: 'ru',
        leadTemp: 'warm',
        leadReason: 'Новое обращение из Instagram Direct.',
        needsManager: false,
        escalationReason: '',
        aiActive: true,
        assignedManager: null,
        status: 'open',
        dealAmountSom: null,
        unreadCount: 0,
        followUpNeeded: false,
        orderDetails: {
          service: 'Не указана',
          quantity: 'Не указан',
          deadline: 'Не указан',
          hasMockup: false,
          estimatedSum: 'Не рассчитан',
        },
        messages: [],
        updatedAt: new Date().toISOString(),
      };
    }

    const msg: ChatMessage = {
      id: makeId('ig'),
      sender: 'customer',
      kind: 'text',
      text,
      timestamp: new Date().toISOString(),
    };

    const result = await processIncomingCustomerMessage(chat, msg, undefined, false);
    res.status(200).json({ received: true, chatId: result.chat.id });
  } catch (err) {
    console.error('[webhook/instagram] Processing error:', err);
    res.status(500).json({ error: 'Instagram webhook failed' });
  }
});

app.post('/api/webhook/telegram', async (req: Request, res: Response) => {
  const tgSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (tgSecret) {
    const headerToken = String(req.headers['x-telegram-bot-api-secret-token'] ?? '');
    if (!safeTimingEqual(headerToken, tgSecret)) {
      res.status(401).json({ error: 'Invalid Telegram secret token' });
      return;
    }
  }

  try {
    const tgMsg = req.body?.message;
    const chatId = tgMsg?.chat?.id ? String(tgMsg.chat.id) : '';
    const text = String(tgMsg?.text || tgMsg?.caption || '').trim().slice(0, 2000);
    if (!chatId || !text) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }

    const username = tgMsg?.from?.username
      ? `@${String(tgMsg.from.username).slice(0, 40)}`
      : `tg_${chatId}`;
    const fullName = [tgMsg?.from?.first_name, tgMsg?.from?.last_name]
      .filter(Boolean)
      .join(' ')
      .trim() || username;

    let chat = getChatByPhone(username);
    if (!chat) {
      chat = {
        id: makeId('chat'),
        customerName: fullName.slice(0, 80),
        phone: username,
        channel: 'telegram',
        externalChatId: chatId,
        language: 'ru',
        leadTemp: 'warm',
        leadReason: 'Новое обращение из Telegram.',
        needsManager: false,
        escalationReason: '',
        aiActive: true,
        assignedManager: null,
        status: 'open',
        dealAmountSom: null,
        unreadCount: 0,
        followUpNeeded: false,
        orderDetails: {
          service: 'Не указана',
          quantity: 'Не указан',
          deadline: 'Не указан',
          hasMockup: false,
          estimatedSum: 'Не рассчитан',
        },
        messages: [],
        updatedAt: new Date().toISOString(),
      };
    }

    const msg: ChatMessage = {
      id: makeId('tg'),
      sender: 'customer',
      kind: 'text',
      text,
      timestamp: new Date().toISOString(),
    };

    const result = await processIncomingCustomerMessage(chat, msg, undefined, true);
    res.status(200).json({ ok: true, chatId: result.chat.id });
  } catch (err) {
    console.error('[webhook/telegram] Processing error:', err);
    res.status(500).json({ error: 'Telegram webhook failed' });
  }
});

app.get('/api/integration/status', (_req: Request, res: Response) => {
  const status: IntegrationStatus = {
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    anthropicConfigured: Boolean((process.env.ANTHROPIC_API_KEY || '').trim()),
    whatsappAccessTokenConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
    whatsappPhoneIdConfigured: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID),
    whatsappVerifyTokenConfigured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
    whatsappAppSecretConfigured: Boolean(process.env.WHATSAPP_APP_SECRET),
    instagramAccessTokenConfigured: Boolean(process.env.INSTAGRAM_ACCESS_TOKEN),
    telegramBotTokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    telegramSecretConfigured: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET),
    webhookPath: '/api/webhook/whatsapp',
  };
  res.json({ status });
});

app.post('/api/integration/test-webhook', async (req: Request, res: Response) => {
  const channel: ChatChannel =
    req.body?.channel === 'instagram' || req.body?.channel === 'telegram'
      ? req.body.channel
      : 'whatsapp';

  const defaultTexts: Record<string, string> = {
    whatsapp:
      'Саламатсыздарбы! Биздин компанияга 120 футболкага логотип DTF менен бастырсак канча болот? Үлгү сүрөт барбы?',
    instagram:
      'Привет! Видела ваши сторис, можете показать примеры вышивки на кепках и поло? Надо 30 комплектов.',
    telegram:
      'Добрый день! Нужны 8 уличных виндер-флагов к пятнице для выставки, есть примеры работ?',
  };

  const sampleText =
    typeof req.body?.text === 'string' && req.body.text.trim()
      ? req.body.text.trim().slice(0, 500)
      : defaultTexts[channel];

  const handleMap: Record<string, { name: string; phone: string }> = {
    whatsapp: { name: 'ОсОО «Байлык» (WA Тест)', phone: '+996 707 551 234' },
    instagram: { name: 'Бермет · @bermet_studio', phone: '@bermet_studio' },
    telegram: { name: 'Тимур · @timur_expo', phone: '@timur_expo' },
  };

  const identity = handleMap[channel];
  const existing = getChatByPhone(identity.phone);
  const chat: ChatConversation = existing ?? {
    id: makeId('chat'),
    customerName: identity.name,
    phone: identity.phone,
    channel,
    language: 'ru',
    leadTemp: 'warm',
    leadReason: `Тестовое обращение через ${channel}.`,
    needsManager: false,
    escalationReason: '',
    aiActive: true,
    assignedManager: null,
    status: 'open',
    dealAmountSom: null,
    unreadCount: 0,
    followUpNeeded: false,
    orderDetails: {
      service: 'Не указана',
      quantity: 'Не указан',
      deadline: 'Не указан',
      hasMockup: false,
      estimatedSum: 'Не рассчитан',
    },
    messages: [],
    updatedAt: new Date().toISOString(),
  };

  const msg: ChatMessage = {
    id: makeId('wh'),
    sender: 'customer',
    kind: 'text',
    text: sampleText,
    timestamp: new Date().toISOString(),
  };

  const result = await processIncomingCustomerMessage(chat, msg, undefined, false);
  if (result.aiError) {
    res.status(502).json({ chat: result.chat, error: result.aiError });
    return;
  }
  res.json({ chat: result.chat });
});

// ============================================================================
// VITE DEV MIDDLEWARE / STATIC PRODUCTION DIST
// ============================================================================
async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[panurtex-ai] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[panurtex-ai] Failed to start server:', err);
  process.exit(1);
});
