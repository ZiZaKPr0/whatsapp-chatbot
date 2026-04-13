import "dotenv/config";
import path from "node:path";
import { mkdirSync } from "node:fs";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

function optional(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

function optionalInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

const dbPath = optional("DATABASE_PATH", "./data/chatbot.db");
const dbDir = path.dirname(dbPath);
try {
  mkdirSync(dbDir, { recursive: true });
} catch {
  // ignore
}

export const config = {
  whatsappToken: process.env.WHATSAPP_TOKEN ?? "",
  whatsappPhoneId: process.env.WHATSAPP_PHONE_ID ?? "",
  webhookVerifyToken: (process.env.WEBHOOK_VERIFY_TOKEN ?? "").trim(),
  openaiApiKey: process.env.OPENAI_API_KEY ?? "",
  adminApiKey: process.env.ADMIN_API_KEY ?? "",
  scrapeTargetUrl: optional("SCRAPE_TARGET_URL", "https://www.inmobiliariabazan.com"),
  databasePath: dbPath,
  port: optionalInt("PORT", 3000),
  maxConversationHistory: optionalInt("MAX_CONVERSATION_HISTORY", 20),
  conversationTtlHours: optionalInt("CONVERSATION_TTL_HOURS", 24),
  maxKnowledgeChunks: optionalInt("MAX_KNOWLEDGE_CHUNKS", 5),
  openaiChatModel: optional("OPENAI_CHAT_MODEL", "gpt-4o-mini"),
  openaiEmbeddingModel: optional("OPENAI_EMBEDDING_MODEL", "text-embedding-3-small"),
};

export function assertOpenAiConfigured(): void {
  required("OPENAI_API_KEY");
}

export function assertWhatsAppSendConfigured(): void {
  required("WHATSAPP_TOKEN");
  required("WHATSAPP_PHONE_ID");
}

export function assertAdminConfigured(): void {
  required("ADMIN_API_KEY");
}
