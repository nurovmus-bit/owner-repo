export type LeadTemperature = 'hot' | 'warm' | 'cold';

export type ChatChannel = 'whatsapp' | 'instagram' | 'telegram' | 'simulator';

export type MessageSender = 'customer' | 'ai' | 'manager' | 'system';

export type MessageKind = 'text' | 'voice' | 'file' | 'call' | 'quote';

export interface PortfolioSample {
  id: string;
  category: string;
  title: string;
  caption: string;
  imageUrl: string;
}

export interface ChatMessage {
  id: string;
  sender: MessageSender;
  senderName?: string;
  kind: MessageKind;
  text: string;
  transcript?: string;
  audioDurationSec?: number;
  audioDataUrl?: string;
  fileName?: string;
  fileSize?: string;
  attachedSamples?: PortfolioSample[];
  timestamp: string;
  responseTimeMs?: number;
}

export interface OrderDetails {
  service: string;
  quantity: string;
  deadline: string;
  hasMockup: boolean;
  estimatedSum: string;
}

export interface ChatConversation {
  id: string;
  customerName: string;
  phone: string;
  channel: ChatChannel;
  externalChatId?: string;
  language: 'ru' | 'kg';
  leadTemp: LeadTemperature;
  leadReason: string;
  needsManager: boolean;
  escalationReason: string;
  aiActive: boolean;
  assignedManager: string | null;
  status: 'open' | 'won' | 'archived';
  dealAmountSom: number | null;
  unreadCount: number;
  followUpNeeded?: boolean;
  followUpNote?: string;
  orderDetails: OrderDetails;
  messages: ChatMessage[];
  updatedAt: string;
}

export type ProductionStage = 'mockup' | 'printing' | 'ready' | 'delivered';

export interface ProductionOrder {
  id: string;
  orderNumber: string;
  chatId: string | null;
  customerName: string;
  phone: string;
  channel: ChatChannel;
  language: 'ru' | 'kg';
  service: string;
  quantity: string;
  deadline: string;
  amountSom: number;
  mockupFile: string;
  stage: ProductionStage;
  notes: string;
  notifiedReady: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceCatalogItem {
  id: string;
  category: string;
  title: string;
  priceFrom: string;
  turnaround: string;
  minOrder: string;
  description: string;
  requiresManagerQuote: boolean;
}

export interface AssistantGuardrails {
  companyName: string;
  tagline: string;
  address: string;
  workingHours: string;
  phone: string;
  fileInstructions: string;
  noHallucinationRule: boolean;
  neverEvaluateMockups: boolean;
  escalateNonStandardOrders: boolean;
  bilingualAutoDetect: boolean;
  collectOrderDetails: boolean;
  autoSendPortfolioSamples: boolean;
  aiProvider: 'auto' | 'claude' | 'gemini';
  aiSpeedMode: 'fast' | 'balanced' | 'accurate';
  toneNotes: string;
}

export interface KnowledgeBase {
  services: ServiceCatalogItem[];
  portfolioSamples: PortfolioSample[];
  guardrails: AssistantGuardrails;
  updatedAt: string;
}

export interface ExecutiveDigest {
  generatedAt: string;
  language: 'ru' | 'kg';
  summary: string;
  topService: string;
  highlights: string[];
  urgentActions: string[];
}

export interface IntegrationStatus {
  geminiConfigured: boolean;
  anthropicConfigured: boolean;
  whatsappAccessTokenConfigured: boolean;
  whatsappPhoneIdConfigured: boolean;
  whatsappVerifyTokenConfigured: boolean;
  whatsappAppSecretConfigured: boolean;
  instagramAccessTokenConfigured: boolean;
  telegramBotTokenConfigured: boolean;
  telegramSecretConfigured: boolean;
  webhookPath: string;
}
