# Chatbot WhatsApp — Inmobiliaria Bazán

Backend en **Node.js + TypeScript** para un asistente en WhatsApp (Meta Cloud API) con **OpenAI** (respuestas + embeddings), **RAG** sobre el contenido scrapeado de la web y **consulta estructurada** de propiedades en SQLite.

## Requisitos

- Node.js **20+**
- Cuenta Meta con **WhatsApp Cloud API**
- API key de **OpenAI**
- VPS con HTTPS (Nginx + Let’s Encrypt) para el webhook

## Configuración

1. Copia `.env.example` a `.env` y rellena:

   - `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`: token y Phone Number ID de la app en Meta.
   - `WEBHOOK_VERIFY_TOKEN`: cadena secreta; la misma que configures al registrar el webhook en Meta.
   - `OPENAI_API_KEY`
   - `ADMIN_API_KEY`: protege los endpoints `/admin/*`.
   - `SCRAPE_TARGET_URL` (por defecto `https://www.inmobiliariabazan.com`)

2. Instalación y arranque:

```bash
npm install
npm run build
npm start
```

Desarrollo con recarga:

```bash
npm run dev
```

## Base de conocimiento (web)

El **scraping no se ejecuta en cada mensaje**. Actualiza la base con:

```bash
npm run scrape
```

o en producción (con el servidor levantado y `ADMIN_API_KEY`):

```http
POST /admin/scrape
Header: x-admin-key: <tu clave>
```

Esto:

- Borra chunks con origen `web:*`, reextrae secciones (`#about`, `#services`, `#tasacion`, `#hipotecas`, `#contact`), genera embeddings y los guarda en SQLite.
- Descubre referencias de propiedades en las listas públicas, scrapea cada ficha y **sustituye** la tabla `properties`.

## Documentos adicionales

- `POST /admin/knowledge/text` — JSON `{ "title": "...", "text": "..." }`
- `POST /admin/knowledge/upload` — `multipart/form-data` campo `file`: `.pdf`, `.docx`, `.txt`, `.md`

## WhatsApp (Meta)

1. En la app de Meta, producto WhatsApp, configura el webhook:
   - URL: `https://tu-dominio.com/webhook`
   - Campo: `messages`
   - Verify token: igual que `WEBHOOK_VERIFY_TOKEN`
2. Suscríbete a los eventos necesarios y usa un **token de acceso permanente** con permisos de WhatsApp.

El servidor responde `200` al webhook y procesa el mensaje en segundo plano.

## Endpoints útiles

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/health` | Estado |
| GET | `/webhook` | Verificación Meta |
| POST | `/webhook` | Eventos entrantes |
| GET | `/admin/health` | Propiedades y chunks en BD |
| POST | `/admin/scrape` | Ejecutar scraping completo |
| GET | `/admin/knowledge` | Listar chunks |
| DELETE | `/admin/knowledge/:id` | Borrar un chunk |

En `/admin/*` usa el header `x-admin-key` o `Authorization: Bearer ...`.

## Despliegue en VPS

- `npm run build` y ejecuta `node dist/index.js` con **PM2** o **systemd**.
- Coloca Nginx como proxy inverso a `http://127.0.0.1:3000` con TLS.
- Programa el scraping, por ejemplo cada 6 horas:

```cron
0 */6 * * * cd /ruta/al/proyecto && /usr/bin/npm run scrape
```

(Asegúrate de que el cron tenga `OPENAI_API_KEY` y rutas correctas; o llama a `POST /admin/scrape` desde un cron con `curl`.)

## Contexto de conversación

Los mensajes se guardan por número (`conversations` en SQLite). Solo se envían a OpenAI los últimos `MAX_CONVERSATION_HISTORY` mensajes dentro de `CONVERSATION_TTL_HOURS` horas.

## Licencia

Uso privado para el negocio.
