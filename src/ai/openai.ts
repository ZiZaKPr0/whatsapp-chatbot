import OpenAI from "openai";
import { config, assertOpenAiConfigured } from "../config.js";
import { searchPropertiesTool } from "./functions.js";
import { searchProperties, type PropertyRow } from "../knowledge/properties.js";
import { buildKnowledgeContext } from "./rag.js";

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!client) {
    assertOpenAiConfigured();
    client = new OpenAI({ apiKey: config.openaiApiKey });
  }
  return client;
}

function systemPrompt(knowledgeBlock: string): string {
  const kb = knowledgeBlock.trim()
    ? `\n\n--- Información de la web y documentos internos (puede estar incompleta) ---\n${knowledgeBlock}\n--- Fin información ---`
    : "";
  return `Eres el asistente virtual de Inmobiliaria Bazán, en Málaga (Calle Mármoles 39). Respondes por WhatsApp.

Reglas:
- Idioma: español, tono profesional y cercano. Mensajes claros y relativamente breves.
- Usa SIEMPRE la herramienta search_properties cuando el usuario mencione una referencia (ref), pida una ficha, busque inmuebles, precio, zona, habitaciones o disponibilidad. Si dan un número de referencia, llama primero a search_properties solo con ref (número o texto).
- Si falta un dato para buscar, haz una pregunta corta o haz una búsqueda razonablemente amplia y ofrece opciones.
- No inventes precios ni datos de fichas: si no aparecen en los resultados de la herramienta o en el bloque de conocimiento, dilo y ofrece contacto humano.
- Contacto: teléfono 672 594 724, email info@inmobiliariabazan.com, WhatsApp del negocio disponible en la web.
- Cuando cites propiedades, incluye: nombre/título, referencia, precio, m², habitaciones si existen, zona y el enlace url de la ficha.
- No prometas visitas concretas sin derivar a un agente humano.${kb}`;
}

function serializePropertyRows(rows: PropertyRow[]): unknown[] {
  return rows.map((r) => {
    let features: unknown[] = [];
    if (r.features) {
      try {
        features = JSON.parse(r.features) as unknown[];
      } catch {
        features = [];
      }
    }
    return {
      ref: r.ref,
      title: r.title,
      property_type: r.property_type,
      transaction_type: r.transaction_type,
      price: r.price,
      area_m2: r.area_m2,
      bedrooms: r.bedrooms,
      bathrooms: r.bathrooms,
      location: r.location,
      features,
      description: r.description ? r.description.slice(0, 800) : null,
      url: r.url,
    };
  });
}

function normalizeRef(raw: unknown): string | undefined {
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (typeof raw === "number" && Number.isFinite(raw)) return String(Math.trunc(raw));
  return undefined;
}

function runSearchTool(args: Record<string, unknown>): unknown {
  const limit = typeof args.limit === "number" ? args.limit : 10;
  const features_any = Array.isArray(args.features_any)
    ? (args.features_any as unknown[]).filter((x): x is string => typeof x === "string")
    : undefined;

  return serializePropertyRows(
    searchProperties({
      transaction_type: typeof args.transaction_type === "string" ? args.transaction_type : undefined,
      property_type: typeof args.property_type === "string" ? args.property_type : undefined,
      max_price: typeof args.max_price === "number" ? args.max_price : undefined,
      min_price: typeof args.min_price === "number" ? args.min_price : undefined,
      min_bedrooms: typeof args.min_bedrooms === "number" ? args.min_bedrooms : undefined,
      location_contains:
        typeof args.location_contains === "string" ? args.location_contains : undefined,
      features_any,
      ref: normalizeRef(args.ref),
      limit,
    })
  );
}

export async function generateAssistantReply(
  userMessage: string,
  history: OpenAI.Chat.ChatCompletionMessageParam[]
): Promise<string> {
  const knowledgeBlock = await buildKnowledgeContext(userMessage);
  const tools: OpenAI.Chat.ChatCompletionTool[] = [searchPropertiesTool];

  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt(knowledgeBlock) },
    ...history,
    { role: "user", content: userMessage },
  ];

  const openai = getClient();
  let response = await openai.chat.completions.create({
    model: config.openaiChatModel,
    messages,
    tools,
    tool_choice: "auto",
    temperature: 0.4,
  });

  for (let step = 0; step < 6; step++) {
    const choice = response.choices[0];
    if (!choice?.message) break;
    const msg = choice.message;
    const toolCalls = msg.tool_calls;
    if (!toolCalls?.length) {
      const text = msg.content?.trim();
      return text || "En este momento no puedo generar una respuesta. Prueba de nuevo en unos minutos.";
    }

    messages.push(msg);

    for (const call of toolCalls) {
      if (call.type !== "function") continue;
      let payload: unknown = { error: "unknown_tool" };
      if (call.function.name === "search_properties") {
        try {
          const args = JSON.parse(call.function.arguments || "{}") as Record<string, unknown>;
          payload = runSearchTool(args);
        } catch {
          payload = { error: "invalid_arguments" };
        }
      }
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(payload),
      });
    }

    response = await openai.chat.completions.create({
      model: config.openaiChatModel,
      messages,
      tools,
      tool_choice: "auto",
      temperature: 0.4,
    });
  }

  const final = response.choices[0]?.message?.content?.trim();
  return final || "No he podido completar la consulta. ¿Puedes reformular la pregunta?";
}
