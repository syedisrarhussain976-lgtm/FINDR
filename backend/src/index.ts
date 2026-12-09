import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { getDb } from "./db/database.js";
import { ensureInitialSeed } from "./db/seedDemo.js";

async function startServer() {
  getDb();
  await ensureInitialSeed();

  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`[FINDR] Backend listening on http://localhost:${env.PORT}`);
    console.log(`[FINDR] Storage mode: ${env.STORAGE_BACKEND} | Gemini configured: ${Boolean(env.GEMINI_API_KEY)}`);
  });
}

startServer().catch((err) => {
  console.error("[FINDR] Fatal startup error:", err);
  process.exit(1);
});
