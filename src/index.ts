import "dotenv/config";
import express from "express";
import { config } from "./config.js";
import { getDb } from "./db/database.js";
import { handleWebhookVerify, handleWebhookPost } from "./whatsapp/webhook.js";
import { registerAdminRoutes } from "./admin/routes.js";

getDb();

const app = express();
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/webhook", handleWebhookVerify);
app.post("/webhook", (req, res) => {
  void handleWebhookPost(req, res);
});

registerAdminRoutes(app);

app.listen(config.port, () => {
  console.log(`Servidor en http://0.0.0.0:${config.port}`);
  const wv = config.webhookVerifyToken;
  console.log(
    wv.length > 0
      ? `Webhook: verify token cargado (${wv.length} caracteres).`
      : "Webhook: AVISO — WEBHOOK_VERIFY_TOKEN vacío. Meta no podrá verificar; revisa .env y reinicia."
  );
});
