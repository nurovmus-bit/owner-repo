import fs from 'node:fs';
import path from 'node:path';
import type {
  ChatConversation,
  KnowledgeBase,
  LeadTemperature,
  PortfolioSample,
  ProductionOrder,
} from '../src/types.ts';

interface DatabaseSchema {
  chats: ChatConversation[];
  orders: ProductionOrder[];
  knowledge: KnowledgeBase;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'panurtex-db.json');

export function createDefaultPortfolioSamples(): PortfolioSample[] {
  return [
    {
      id: 'sample-dtf',
      category: 'DTF-печать',
      title: 'DTF-печать на хлопковых футболках и худи',
      caption: 'Яркий полноцветный DTF-принт на чёрном и изумрудном хлопке (50+ стирок).',
      imageUrl: '/src/assets/images/sample_dtf_tshirt_1795797957434.jpg',
    },
    {
      id: 'sample-embroidery',
      category: 'Машинная вышивка',
      title: 'Вышивка логотипа на поло и кепках',
      caption: 'Плотная компьютерная вышивка фирменного шеврона на белом поло и кепке.',
      imageUrl: '/src/assets/images/sample_embroidery_cap_1795797958271.jpg',
    },
    {
      id: 'sample-sublimation',
      category: 'Сублимация',
      title: 'Сублимация на спортивной форме и кружках',
      caption: 'Стойкая сублимационная печать на дышащей спортивной форме и сувенирных кружках.',
      imageUrl: '/src/assets/images/sample_sublimation_jersey_1795797959694.jpg',
    },
    {
      id: 'sample-flags',
      category: 'Флаги и баннеры',
      title: 'Корпоративные виндер-флаги и баннеры',
      caption: 'Уличные виндер-флаги и выставочные баннеры с прошивкой и яркой цветопередачей.',
      imageUrl: '/src/assets/images/sample_flags_banners_1795797959518.jpg',
    },
  ];
}

function createDefaultKnowledgeBase(): KnowledgeBase {
  return {
    updatedAt: new Date().toISOString(),
    portfolioSamples: createDefaultPortfolioSamples(),
    services: [
      {
        id: 'dtf',
        category: 'DTF-печать',
        title: 'DTF-печать на одежде и текстиле',
        priceFrom: 'от 150 сом',
        turnaround: '1–3 рабочих дня',
        minOrder: 'от 1 шт.',
        description:
          'Полноцветная DTF-печать на футболках, худи, свитшотах, шопперах и спецодежде. Подходит для хлопка, смесовых и синтетических тканей любого цвета. Выдерживает более 50 стирок.',
        requiresManagerQuote: false,
      },
      {
        id: 'sublimation',
        category: 'Сублимация',
        title: 'Сублимационная печать',
        priceFrom: 'от 75 сом',
        turnaround: '1–2 рабочих дня',
        minOrder: 'от 1 шт.',
        description:
          'Яркая сублимация на белых и светлых синтетических тканях, спортивной форме, кружках и сувенирной продукции. Краска впитывается в волокно и не ощущается на ощупь.',
        requiresManagerQuote: false,
      },
      {
        id: 'embroidery',
        category: 'Машинная вышивка',
        title: 'Компьютерная машинная вышивка',
        priceFrom: 'по расчёту макета (от 120 сом)',
        turnaround: '2–5 рабочих дней',
        minOrder: 'от 10 шт. (единичные по согласованию)',
        description:
          'Премиальная вышивка логотипов и шевронов на поло, кепках, худи, халатах и униформе. Итоговая цена зависит от размера, сложности (количества стежков) и тиража.',
        requiresManagerQuote: true,
      },
      {
        id: 'flags',
        category: 'Флаги и баннеры',
        title: 'Печать флагов, виндер-флагов и баннеров',
        priceFrom: 'от 650 сом',
        turnaround: '2–4 рабочих дня',
        minOrder: 'от 1 шт.',
        description:
          'Изготовление корпоративных, уличных, настольных флагов, виндеров, пресс-воллов и баннеров. Сквозная или двусторонняя печать с прошивкой и люверсами.',
        requiresManagerQuote: false,
      },
      {
        id: 'corporate',
        category: 'Корпоративные заказы',
        title: 'Корпоративный мерч и брендирование униформы',
        priceFrom: 'оптовый прайс от 50 шт.',
        turnaround: '3–7 рабочих дней',
        minOrder: 'от 20 шт.',
        description:
          'Комплексное брендирование для компаний, мероприятий, кафе и производств: футболки, поло, худи, жилеты, кепки и шопперы под ключ. Работаем по договору, безналичный расчёт и закрывающие документы.',
        requiresManagerQuote: true,
      },
    ],
    guardrails: {
      companyName: 'Panurtex',
      tagline: 'Мы печатаем эмоции, не вещи',
      address:
        'г. Бишкек, ул. Ибраимова 115 (самовывоз и курьерская доставка по Бишкеку и регионам КР)',
      workingHours: 'Пн–Сб: 09:00–18:00, Вс: выходной (ассистент принимает заявки 24/7)',
      phone: '+996 700 264 555',
      fileInstructions:
        'Для печати подойдут векторные файлы CDR, AI, EPS, PDF или PNG 300 dpi на прозрачном фоне. Просто отправьте файл прямо сюда в чат — наш менеджер проверит качество макета перед запуском.',
      noHallucinationRule: true,
      neverEvaluateMockups: true,
      escalateNonStandardOrders: true,
      bilingualAutoDetect: true,
      collectOrderDetails: true,
      autoSendPortfolioSamples: true,
      aiProvider: 'auto',
      aiSpeedMode: 'fast',
      toneNotes:
        'Дружелюбный, краткий и деловой стиль общения в мессенджере. Отвечай по делу (2–4 коротких предложения), без лишней воды. Если клиент пишет на кыргызском — отвечай на грамотном живом кыргызском. Если на русском — на русском.',
    },
  };
}

function createAdditionalMultiChannelChats(): ChatConversation[] {
  const now = Date.now();
  const min = 60 * 1000;
  const samples = createDefaultPortfolioSamples();

  return [
    {
      id: 'chat-aidana-ig',
      customerName: 'Айдана · @aidana_wear',
      phone: '@aidana_wear',
      channel: 'instagram',
      language: 'kg',
      leadTemp: 'hot',
      leadReason: 'Instagram Direct: 45 худиге DTF басып чыгаруу сурады, үлгүлөрдү көрдү.',
      needsManager: false,
      escalationReason: '',
      aiActive: true,
      assignedManager: null,
      status: 'open',
      dealAmountSom: null,
      unreadCount: 1,
      followUpNeeded: true,
      followUpNote: 'Үлгү сүрөт жөнөтүлдү, бирок 4 сааттан бери макет жибере элек',
      orderDetails: {
        service: 'DTF-печать на худи',
        quantity: '45 шт.',
        deadline: 'К следующей неделе',
        hasMockup: false,
        estimatedSum: 'от 6 750 сом (печать)',
      },
      updatedAt: new Date(now - 260 * min).toISOString(),
      messages: [
        {
          id: 'm-ig1',
          sender: 'customer',
          kind: 'text',
          text: 'Саламатсыздарбы! Кара худилерге DTF печать кандай көрүнөт? 45 даанага заказ берсекпи дегенбиз, үлгү сүрөт барбы?',
          timestamp: new Date(now - 262 * min).toISOString(),
        },
        {
          id: 'm-ig2',
          sender: 'ai',
          senderName: 'AI-ассистент',
          kind: 'text',
          text: 'Саламатсызбы! Кара пахта худилерде DTF-печать абдан ачык жана бышык турат (50+ жууганга чыдайт). 45 даанага опт арзандатуу каралат, баасы 150 сомдон башталат. Төмөндө биздин даяр ишибиздин үлгүсү — макетиңизди жиберсеңиз так эсептеп беребиз.',
          attachedSamples: [samples[0]],
          timestamp: new Date(now - 260 * min).toISOString(),
          responseTimeMs: 1350,
        },
      ],
    },
    {
      id: 'chat-kyrgyzstroy-tg',
      customerName: 'ОсОО «Кыргыз Строй»',
      phone: '@kyrgyzstroy_kg',
      channel: 'telegram',
      language: 'ru',
      leadTemp: 'hot',
      leadReason: 'Telegram: оптовый запрос на 12 уличных виндер-флагов и баннер.',
      needsManager: true,
      escalationReason: 'Запросили коммерческое предложение (КП) с безналичным расчётом.',
      aiActive: true,
      assignedManager: null,
      status: 'open',
      dealAmountSom: null,
      unreadCount: 1,
      followUpNeeded: false,
      orderDetails: {
        service: 'Флаги и баннеры',
        quantity: '12 виндер-флагов + 2 баннера',
        deadline: 'До конца недели',
        hasMockup: false,
        estimatedSum: 'от 9 800 сом',
      },
      updatedAt: new Date(now - 28 * min).toISOString(),
      messages: [
        {
          id: 'm-tg1',
          sender: 'customer',
          kind: 'text',
          text: 'Здравствуйте! Нужно 12 уличных виндер-флагов и 2 баннера на открытие жилого комплекса до конца недели. Можете скинуть фото примеров и КП по безналу?',
          timestamp: new Date(now - 29 * min).toISOString(),
        },
        {
          id: 'm-tg2',
          sender: 'ai',
          senderName: 'AI-ассистент',
          kind: 'text',
          text: 'Здравствуйте! Изготавливаем виндер-флаги и выставочные баннеры за 2–4 рабочих дня, работаем с компаниями по договору и безналичному расчёту. Прикрепляю пример наших готовых флагов — я уже передал ваш запрос менеджеру для подготовки точного КП.',
          attachedSamples: [samples[3]],
          timestamp: new Date(now - 28 * min).toISOString(),
          responseTimeMs: 1510,
        },
      ],
    },
  ];
}

function createDefaultChats(): ChatConversation[] {
  const now = Date.now();
  const min = 60 * 1000;

  return [
    {
      id: 'chat-aibek',
      customerName: 'Айбек Ж.',
      phone: '+996 700 412 890',
      channel: 'whatsapp',
      language: 'ru',
      leadTemp: 'hot',
      leadReason: 'Крупный заказ, указан конкретный тираж (200 шт.).',
      needsManager: false,
      escalationReason: '',
      aiActive: true,
      assignedManager: null,
      status: 'open',
      dealAmountSom: null,
      unreadCount: 1,
      followUpNeeded: true,
      followUpNote: 'Крупный заказ на 200 шт., ещё не прислал макет',
      orderDetails: {
        service: 'DTF-печать на футболках',
        quantity: '200 шт.',
        deadline: 'Не указан',
        hasMockup: false,
        estimatedSum: 'от 30 000 сом',
      },
      updatedAt: new Date(now - 4 * min).toISOString(),
      messages: [
        {
          id: 'm-a1',
          sender: 'customer',
          kind: 'text',
          text: 'Здравствуйте, нужно 200 футболок с логотипом',
          timestamp: new Date(now - 5 * min).toISOString(),
        },
        {
          id: 'm-a2',
          sender: 'ai',
          senderName: 'AI-ассистент',
          kind: 'text',
          text: 'Здравствуйте! На 200 штук отлично подойдёт DTF-печать (от 150 сом) или сублимация (от 75 сом для светлых синтетических тканей). Подскажите, к какой дате нужен заказ? Пришлите файл макета сюда, и менеджер подготовит оптовый расчёт.',
          timestamp: new Date(now - 4 * min).toISOString(),
          responseTimeMs: 1420,
        },
      ],
    },
    {
      id: 'chat-altyn',
      customerName: 'ИП «Алтын»',
      phone: '+996 555 883 210',
      channel: 'whatsapp',
      language: 'ru',
      leadTemp: 'hot',
      leadReason: 'Корпоративный заказ униформы + прислан файл макета и запрос вышивки.',
      needsManager: true,
      escalationReason:
        'Нестандартный корпоративный заказ и проверка макета — требуется расчёт менеджера.',
      aiActive: true,
      assignedManager: null,
      status: 'open',
      dealAmountSom: null,
      unreadCount: 2,
      followUpNeeded: false,
      orderDetails: {
        service: 'Машинная вышивка',
        quantity: '80 поло + 40 кепок',
        deadline: 'К следующей пятнице',
        hasMockup: true,
        estimatedSum: 'По расчёту менеджера',
      },
      updatedAt: new Date(now - 11 * min).toISOString(),
      messages: [
        {
          id: 'm-al1',
          sender: 'customer',
          kind: 'text',
          text: 'Добрый день! По корпоративному заказу: нам нужна вышивка логотипа на 80 поло и 40 кепок к следующей пятнице. Сколько выйдет с безналом?',
          timestamp: new Date(now - 14 * min).toISOString(),
        },
        {
          id: 'm-al2',
          sender: 'ai',
          senderName: 'AI-ассистент',
          kind: 'text',
          text: 'Добрый день! Мы выполняем машинную вышивку на поло и кепках, работаем с корпоративными клиентами по договору и безналичному расчёту. Точная стоимость вышивки зависит от размера логотипа и количества стежков. Пришлите, пожалуйста, ваш макет — я уже передал заявку менеджеру для точного расчёта.',
          timestamp: new Date(now - 13 * min).toISOString(),
          responseTimeMs: 1680,
        },
        {
          id: 'm-al3',
          sender: 'customer',
          kind: 'file',
          text: 'Отправляю логотип в векторе',
          fileName: 'Altyn_Logo_Final.cdr',
          fileSize: '2.4 MB',
          timestamp: new Date(now - 11 * min).toISOString(),
        },
      ],
    },
    {
      id: 'chat-bakytbek',
      customerName: 'Бакытбек Т.',
      phone: '+996 772 309 451',
      channel: 'whatsapp',
      language: 'kg',
      leadTemp: 'hot',
      leadReason: 'Голосовое сообщение на кыргызском: конкретный заказ на 60 худи с DTF-печатью.',
      needsManager: false,
      escalationReason: '',
      aiActive: true,
      assignedManager: null,
      status: 'open',
      dealAmountSom: null,
      unreadCount: 1,
      followUpNeeded: false,
      orderDetails: {
        service: 'DTF-печать на худи',
        quantity: '60 шт.',
        deadline: 'За 4 дня',
        hasMockup: false,
        estimatedSum: 'от 9 000 сом (печать)',
      },
      updatedAt: new Date(now - 19 * min).toISOString(),
      messages: [
        {
          id: 'm-b1',
          sender: 'customer',
          kind: 'voice',
          text: 'Саламатсыздарбы! Биздин командага 60 худиге логотип бастырыш керек эле, 4 күндө даяр болобу?',
          transcript:
            'Саламатсыздарбы! Биздин командага 60 худиге логотип бастырыш керек эле, 4 күндө даяр болобу?',
          audioDurationSec: 7,
          timestamp: new Date(now - 20 * min).toISOString(),
        },
        {
          id: 'm-b2',
          sender: 'ai',
          senderName: 'AI-ассистент',
          kind: 'text',
          text: 'Саламатсызбы! Ооба, 60 худиге DTF-печать абдан жакшы турат — баасы 150 сомдон башталат, даярдоо мөөнөтү 1–3 жумушчу күн (4 күндө үлгүрөбүз). Логотибиңиздин файлын (PNG, PDF же CDR) ушул жерге жөнөтсөңүз, менеджерибиз так баасын эсептеп берет.',
          timestamp: new Date(now - 19 * min).toISOString(),
          responseTimeMs: 1890,
        },
      ],
    },
    ...createAdditionalMultiChannelChats(),
    {
      id: 'chat-nazgul',
      customerName: 'Назгуль',
      phone: '+996 501 644 128',
      channel: 'whatsapp',
      language: 'ru',
      leadTemp: 'warm',
      leadReason: 'Интересуется стоимостью флагов, уточняет детали.',
      needsManager: false,
      escalationReason: '',
      aiActive: true,
      assignedManager: null,
      status: 'open',
      dealAmountSom: null,
      unreadCount: 0,
      followUpNeeded: true,
      followUpNote: 'Спросила цену флага и не ответила на уточнение размера',
      orderDetails: {
        service: 'Флаги и баннеры',
        quantity: 'Не указан',
        deadline: 'Не указан',
        hasMockup: false,
        estimatedSum: 'от 650 сом',
      },
      updatedAt: new Date(now - 320 * min).toISOString(),
      messages: [
        {
          id: 'm-n1',
          sender: 'customer',
          kind: 'text',
          text: 'Сколько стоит флаг?',
          timestamp: new Date(now - 321 * min).toISOString(),
        },
        {
          id: 'm-n2',
          sender: 'ai',
          senderName: 'AI-ассистент',
          kind: 'text',
          text: 'Здравствуйте! Изготовление флагов стоит от 650 сом, срок 2–4 рабочих дня. Подскажите, пожалуйста, какой размер флага нужен (уличный, настольный или виндер) и сколько штук?',
          timestamp: new Date(now - 320 * min).toISOString(),
          responseTimeMs: 1180,
        },
      ],
    },
    {
      id: 'chat-ruslan',
      customerName: 'Руслан',
      phone: '+996 708 119 304',
      channel: 'whatsapp',
      language: 'ru',
      leadTemp: 'cold',
      leadReason: 'Клиент отложил решение («спасибо, я подумаю»).',
      needsManager: false,
      escalationReason: '',
      aiActive: true,
      assignedManager: null,
      status: 'open',
      dealAmountSom: null,
      unreadCount: 0,
      followUpNeeded: true,
      followUpNote: 'Отложил заказ («подумаю») — можно мягко напомнить через день',
      orderDetails: {
        service: 'Сублимация',
        quantity: '5 шт.',
        deadline: 'Не указан',
        hasMockup: false,
        estimatedSum: 'от 375 сом',
      },
      updatedAt: new Date(now - 1440 * min).toISOString(),
      messages: [
        {
          id: 'm-r1',
          sender: 'customer',
          kind: 'text',
          text: 'Здравствуйте, сколько стоит печать на белых футболках 5 штук?',
          timestamp: new Date(now - 1445 * min).toISOString(),
        },
        {
          id: 'm-r2',
          sender: 'ai',
          senderName: 'AI-ассистент',
          kind: 'text',
          text: 'Здравствуйте! Сублимация на белых синтетических футболках — от 75 сом, DTF-печать на хлопке — от 150 сом. Срок 1–2 дня. Подсказать по макету?',
          timestamp: new Date(now - 1444 * min).toISOString(),
          responseTimeMs: 1250,
        },
        {
          id: 'm-r3',
          sender: 'customer',
          kind: 'text',
          text: 'Спасибо, я подумаю',
          timestamp: new Date(now - 1440 * min).toISOString(),
        },
      ],
    },
    {
      id: 'chat-nomad',
      customerName: 'Nomad Coffee',
      phone: '+996 550 902 771',
      channel: 'whatsapp',
      language: 'ru',
      leadTemp: 'hot',
      leadReason: 'Сделка закрыта — оплачен заказ на 100 брендированных футболок.',
      needsManager: false,
      escalationReason: '',
      aiActive: false,
      assignedManager: 'Алина (Менеджер)',
      status: 'won',
      dealAmountSom: 42500,
      unreadCount: 0,
      followUpNeeded: false,
      orderDetails: {
        service: 'DTF-печать / Корпоративные заказы',
        quantity: '100 шт.',
        deadline: 'Завтра до 16:00',
        hasMockup: true,
        estimatedSum: '42 500 сом',
      },
      updatedAt: new Date(now - 240 * min).toISOString(),
      messages: [
        {
          id: 'm-nc1',
          sender: 'customer',
          kind: 'text',
          text: 'Нам нужно 100 футболок для бариста с принтом на спине и груди.',
          timestamp: new Date(now - 260 * min).toISOString(),
        },
        {
          id: 'm-nc2',
          sender: 'ai',
          senderName: 'AI-ассистент',
          kind: 'text',
          text: 'Здравствуйте! Для 100 футболок с двусторонним принтом отлично подойдёт DTF-печать (от 150 сом за нанесение), на тираж от 50 штук действует оптовый прайс. Пришлите макет, подключаю менеджера для расчёта!',
          timestamp: new Date(now - 259 * min).toISOString(),
          responseTimeMs: 1310,
        },
        {
          id: 'm-nc3',
          sender: 'manager',
          senderName: 'Алина (Менеджер)',
          kind: 'text',
          text: 'Добрый день! Проверила макет — качество отличное. С учётом оптовой скидки на 100 штук итог 42 500 сом, срок 3 дня. Отправляю реквизиты на оплату.',
          timestamp: new Date(now - 245 * min).toISOString(),
        },
        {
          id: 'm-nc4',
          sender: 'system',
          kind: 'text',
          text: 'Сделка закрыта («Купил») · Сумма: 42 500 сом',
          timestamp: new Date(now - 240 * min).toISOString(),
        },
      ],
    },
  ];
}

function createDefaultOrders(): ProductionOrder[] {
  const now = Date.now();
  const hr = 60 * 60 * 1000;

  return [
    {
      id: 'ord-101',
      orderNumber: 'PNX-1042',
      chatId: 'chat-nomad',
      customerName: 'Nomad Coffee',
      phone: '+996 550 902 771',
      channel: 'whatsapp',
      language: 'ru',
      service: 'DTF-печать на футболках (грудь + спина)',
      quantity: '100 шт.',
      deadline: 'Завтра до 16:00',
      amountSom: 42500,
      mockupFile: 'Nomad_Barista_Print.pdf',
      stage: 'printing',
      notes: 'Чёрный хлопок 220 г/м², печать на груди А6 и спине А3.',
      notifiedReady: false,
      createdAt: new Date(now - 4 * hr).toISOString(),
      updatedAt: new Date(now - 1 * hr).toISOString(),
    },
    {
      id: 'ord-102',
      orderNumber: 'PNX-1041',
      chatId: null,
      customerName: 'ФК «Ала-Тоо»',
      phone: '+996 703 812 900',
      channel: 'whatsapp',
      language: 'kg',
      service: 'Сублимация на спортивной форме',
      quantity: '35 компл.',
      deadline: 'Сегодня до 18:00',
      amountSom: 26250,
      mockupFile: 'AlaToo_Jersey_2026.cdr',
      stage: 'ready',
      notes: 'Номера 1–35 на спине, упаковать по размерам S/M/L/XL.',
      notifiedReady: false,
      createdAt: new Date(now - 28 * hr).toISOString(),
      updatedAt: new Date(now - 2 * hr).toISOString(),
    },
    {
      id: 'ord-103',
      orderNumber: 'PNX-1040',
      chatId: null,
      customerName: 'ОсОО «Бишкек Логистик»',
      phone: '+996 552 440 198',
      channel: 'telegram',
      language: 'ru',
      service: 'Машинная вышивка на жилетах и кепках',
      quantity: '50 жилетов + 50 кепок',
      deadline: 'Послезавтра',
      amountSom: 34000,
      mockupFile: 'BishkekLog_DST.ai',
      stage: 'mockup',
      notes: 'Согласовать пробный образец вышивки (стежки) перед запуском тиража.',
      notifiedReady: false,
      createdAt: new Date(now - 6 * hr).toISOString(),
      updatedAt: new Date(now - 3 * hr).toISOString(),
    },
    {
      id: 'ord-104',
      orderNumber: 'PNX-1039',
      chatId: null,
      customerName: 'Ресторан «Нават»',
      phone: '+996 770 223 551',
      channel: 'whatsapp',
      language: 'ru',
      service: 'Машинная вышивка на фартуках',
      quantity: '40 шт.',
      deadline: 'Выдан вчера',
      amountSom: 19200,
      mockupFile: 'Navat_Gold_Emblem.cdr',
      stage: 'delivered',
      notes: 'Оплачено по безналу, доставлено курьером.',
      notifiedReady: true,
      createdAt: new Date(now - 52 * hr).toISOString(),
      updatedAt: new Date(now - 22 * hr).toISOString(),
    },
  ];
}

let cachedDb: DatabaseSchema | null = null;

function ensureDb(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      if (parsed && Array.isArray(parsed.chats) && parsed.knowledge) {
        let dirty = false;
        const orders = Array.isArray(parsed.orders)
          ? parsed.orders
          : ((dirty = true), createDefaultOrders());

        // Hydrate portfolio samples if upgrading from v1 db
        if (!Array.isArray(parsed.knowledge.portfolioSamples)) {
          parsed.knowledge.portfolioSamples = createDefaultPortfolioSamples();
          dirty = true;
        }
        if (typeof parsed.knowledge.guardrails.autoSendPortfolioSamples !== 'boolean') {
          parsed.knowledge.guardrails.autoSendPortfolioSamples = true;
          dirty = true;
        }
        if (
          parsed.knowledge.guardrails.aiProvider !== 'auto' &&
          parsed.knowledge.guardrails.aiProvider !== 'claude' &&
          parsed.knowledge.guardrails.aiProvider !== 'gemini'
        ) {
          parsed.knowledge.guardrails.aiProvider = 'auto';
          dirty = true;
        }
        if (
          parsed.knowledge.guardrails.aiSpeedMode !== 'fast' &&
          parsed.knowledge.guardrails.aiSpeedMode !== 'balanced' &&
          parsed.knowledge.guardrails.aiSpeedMode !== 'accurate'
        ) {
          parsed.knowledge.guardrails.aiSpeedMode = 'fast';
          dirty = true;
        }
        // Hydrate Instagram & Telegram demo chats if missing
        const hasIgOrTg = parsed.chats.some(
          (c) => c.channel === 'instagram' || c.channel === 'telegram'
        );
        if (!hasIgOrTg) {
          parsed.chats.push(...createAdditionalMultiChannelChats());
          dirty = true;
        }
        // Ensure followUpNeeded flags on quiet leads if missing
        for (const c of parsed.chats) {
          if (typeof c.followUpNeeded !== 'boolean') {
            c.followUpNeeded = c.status === 'open' && (c.leadTemp === 'cold' || !c.orderDetails.hasMockup);
            dirty = true;
          }
        }

        cachedDb = {
          chats: parsed.chats,
          orders,
          knowledge: parsed.knowledge,
        };
        if (dirty) persistDb();
        return cachedDb;
      }
    }
  } catch (err) {
    console.error('[store] Failed to read db, initializing defaults:', err);
  }

  cachedDb = {
    chats: createDefaultChats(),
    orders: createDefaultOrders(),
    knowledge: createDefaultKnowledgeBase(),
  };
  persistDb();
  return cachedDb;
}

function persistDb(): void {
  if (!cachedDb) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(cachedDb, null, 2), 'utf-8');
  } catch (err) {
    console.error('[store] Failed to persist db:', err);
  }
}

const TEMP_WEIGHT: Record<LeadTemperature, number> = {
  hot: 3,
  warm: 2,
  cold: 1,
};

export function sortChats(chats: ChatConversation[]): ChatConversation[] {
  return [...chats].sort((a, b) => {
    if (a.status === 'open' && b.status !== 'open') return -1;
    if (a.status !== 'open' && b.status === 'open') return 1;
    if (a.needsManager && !b.needsManager) return -1;
    if (!a.needsManager && b.needsManager) return 1;
    const tempDiff = TEMP_WEIGHT[b.leadTemp] - TEMP_WEIGHT[a.leadTemp];
    if (tempDiff !== 0) return tempDiff;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

export function getChats(): ChatConversation[] {
  return sortChats(ensureDb().chats);
}

export function getChatById(id: string): ChatConversation | undefined {
  return ensureDb().chats.find((c) => c.id === id);
}

export function getChatByPhone(phone: string): ChatConversation | undefined {
  const normalized = phone.replace(/[^\d+@a-zA-Z0-9_.-]/g, '').toLowerCase();
  return ensureDb().chats.find(
    (c) => c.phone.replace(/[^\d+@a-zA-Z0-9_.-]/g, '').toLowerCase() === normalized
  );
}

export function upsertChat(chat: ChatConversation): ChatConversation {
  const db = ensureDb();
  const idx = db.chats.findIndex((c) => c.id === chat.id);
  if (idx >= 0) {
    db.chats[idx] = chat;
  } else {
    db.chats.unshift(chat);
  }
  persistDb();
  return chat;
}

export function getOrders(): ProductionOrder[] {
  return [...ensureDb().orders].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export function getOrderById(id: string): ProductionOrder | undefined {
  return ensureDb().orders.find((o) => o.id === id);
}

export function getOrderByChatId(chatId: string): ProductionOrder | undefined {
  return ensureDb().orders.find((o) => o.chatId === chatId);
}

export function upsertOrder(order: ProductionOrder): ProductionOrder {
  const db = ensureDb();
  const idx = db.orders.findIndex((o) => o.id === order.id);
  if (idx >= 0) {
    db.orders[idx] = order;
  } else {
    db.orders.unshift(order);
  }
  persistDb();
  return order;
}

export function nextOrderNumber(): string {
  const db = ensureDb();
  const maxNum = db.orders.reduce((max, o) => {
    const match = o.orderNumber.match(/\d+/);
    const val = match ? Number(match[0]) : 1040;
    return Math.max(max, val);
  }, 1042);
  return `PNX-${maxNum + 1}`;
}

export function getKnowledgeBase(): KnowledgeBase {
  return ensureDb().knowledge;
}

export function saveKnowledgeBase(knowledge: KnowledgeBase): KnowledgeBase {
  const db = ensureDb();
  db.knowledge = {
    ...knowledge,
    updatedAt: new Date().toISOString(),
  };
  persistDb();
  return db.knowledge;
}
