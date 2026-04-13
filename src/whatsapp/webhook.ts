import type { Request, Response } from "express";
import type OpenAI from "openai";
import { config } from "../config.js";
import { appendMessage, getMessagesForOpenAI } from "../db/conversations.js";
import { generateAssistantReply } from "../ai/openai.js";
import { sendWhatsAppText } from "./sender.js";

type WaTextMessage = {
  from?: string;
  type?: string;
  text?: { body?: string };
};

function extractMessages(body: unknown): WaTextMessage[] {
  if (!body || typeof body !== "object") return [];
  const entry = (body as { entry?: unknown[] }).entry;
  if (!Array.isArray(entry)) return [];
  const out: WaTextMessage[] = [];
  for (const e of entry) {
    const changes = (e as { changes?: unknown[] }).changes;
    if (!Array.isArray(changes)) continue;
    for (const ch of changes) {
      const value = (ch as { value?: { messages?: unknown[] } }).value;
      const msgs = value?.messages;
      if (!Array.isArray(msgs)) continue;
      for (const m of msgs) out.push(m as WaTextMessage);
    }
  }
  return out;
}

function toOpenAIHistory(
  rows: Array<{ role: "user" | "assistant"; content: string }>
): OpenAI.Chat.ChatCompletionMessageParam[] {
  return rows.map((r) => ({ role: r.role, content: r.content }));
}

function firstQueryString(val: unknown): string | undefined {
  if (typeof val === "string" && val.length > 0) return val;
  if (Array.isArray(val)) {
    const x = val[0];
    if (typeof x === "string" && x.length > 0) return x;
  }
  return undefined;
}

export function handleWebhookVerify(req: Request, res: Response): void {
  const mode = firstQueryString(req.query["hub.mode"]);
  const token = firstQueryString(req.query["hub.verify_token"]);
  const challenge = firstQueryString(req.query["hub.challenge"]);
  const expected = config.webhookVerifyToken;

  if (mode === "subscribe" && token === expected && challenge !== undefined) {
    res.status(200).type("text/plain").send(challenge);
    return;
  }

  console.warn("[webhook] Verificación GET fallida", {
    mode,
    tokenMatch: token === expected,
    hasChallenge: challenge !== undefined,
    expectedLen: expected.length,
    gotTokenLen: token?.length ?? 0,
  });
  res.sendStatus(403);
}

export async function handleWebhookPost(req: Request, res: Response): Promise<void> {
  res.sendStatus(200);

  const msgs = extractMessages(req.body);
  if (msgs.length === 0) {
    return;
  }
  for (const m of msgs) {
    if (m.type !== "text" || !m.from || !m.text?.body) continue;
    const from = m.from;
    const text = m.text.body.trim();
    if (!text) continue;

    console.log("[webhook] Mensaje entrante", { from, preview: text.slice(0, 80) });
    void processIncomingText(from, text).catch((err) => {
      console.error("[webhook] processIncomingText", err);
    });
  }
}

async function processIncomingText(from: string, text: string): Promise<void> {
  const prev = getMessagesForOpenAI(from);
  const history = toOpenAIHistory(prev);

  let reply: string;
  try {
    reply = await generateAssistantReply(text, history);
  } catch (e) {
    console.error("[webhook] OpenAI error", e);
    reply =
      "Ahora mismo tengo un problema técnico al responder. Por favor escribe al672 594 724 o a info@inmobiliariabazan.com.";
  }

  appendMessage(from, "user", text);
  appendMessage(from, "assistant", reply);

  try {
    if (config.whatsappToken && config.whatsappPhoneId) {
      await sendWhatsAppText(from, reply);
      console.log("[webhook] Respuesta enviada por WhatsApp", { to: from, len: reply.length });
    } else {
      console.warn("[webhook] WhatsApp no configurado; respuesta solo en log:", reply.slice(0, 200));
    }
  } catch (e) {
    console.error("[webhook] Fallo al enviar respuesta por WhatsApp", e);
  }
}
