import dotenv from "dotenv";
import path from "node:path";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_TIMEZONE: z.string().default("Asia/Kolkata"),
  FRONTEND_URL: z.string().default("http://localhost:5173"),
  BACKEND_URL: z.string().default("http://localhost:4000"),

  STORAGE_BACKEND: z.enum(["local", "supabase"]).default("local"),
  LOCAL_DB_PATH: z.string().default("./data/findr.sqlite"),
  LOCAL_UPLOADS_DIR: z.string().default("./uploads"),

  JWT_SECRET: z.string().min(16).default("findr-dev-jwt-secret-change-in-prod-2026"),
  REG_NUMBER_HMAC_SECRET: z.string().min(16).default("findr-dev-reg-hmac-secret-change-in-prod"),
  PRIVATE_ANSWER_PEPPER: z.string().min(16).default("findr-dev-answer-pepper-change-in-prod"),
  QR_TOKEN_HMAC_SECRET: z.string().min(16).default("findr-dev-qr-hmac-secret-change-in-prod"),

  CAMPUS_CODE: z.string().default("AURORA_BHONGIR"),
  CAMPUS_NAME: z.string().default("Aurora University, Bhongir Campus"),
  REG_NUMBER_PATTERN: z.string().default("^\\d{2,3}U\\d[A-Z]\\d{4}$"),

  SUPABASE_URL: z.string().optional().default(""),
  SUPABASE_ANON_KEY: z.string().optional().default(""),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(""),
  SUPABASE_STORAGE_BUCKET: z.string().default("item-images"),
  SUPABASE_FLOORPLAN_BUCKET: z.string().default("campus-floorplans"),

  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_VISION_MODEL: z.string().default("gemini-4-hydrogen"),
  GEMINI_REASONING_MODEL: z.string().default("gemini-4-hydrogen"),
  GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  GEMINI_MULTIMODAL_EMBEDDING_MODEL: z.string().default("gemini-embedding-2"),

  SMTP_HOST: z.string().optional().default(""),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),
  SMTP_FROM: z.string().default("FINDR Aurora Campus <noreply@findr.aurora.local>"),

  MATCH_WEIGHT_VISUAL: z.coerce.number().min(0).max(1).default(0.35),
  MATCH_WEIGHT_DESCRIPTION: z.coerce.number().min(0).max(1).default(0.30),
  MATCH_WEIGHT_LOCATION: z.coerce.number().min(0).max(1).default(0.20),
  MATCH_WEIGHT_TIME: z.coerce.number().min(0).max(1).default(0.15),
  MATCH_THRESHOLD_HIGH: z.coerce.number().min(0).max(100).default(75),
  MATCH_THRESHOLD_MEDIUM: z.coerce.number().min(0).max(100).default(50),
  MATCH_THRESHOLD_LOW: z.coerce.number().min(0).max(100).default(35),
  VERIFICATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  VERIFICATION_COOLDOWN_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
});

export const env = envSchema.parse(process.env);

export function getProviderStatus() {
  return {
    storageBackend: env.STORAGE_BACKEND,
    supabaseConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY),
    geminiConfigured: Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0),
    smtpConfigured: Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS),
    timezone: env.APP_TIMEZONE,
  };
}
