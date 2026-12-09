import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { applySqliteSchema } from "./sqliteSchema.js";

let sqliteInstance: DatabaseSync | null = null;
let supabaseAdmin: SupabaseClient | null = null;

export function getDb(customPath?: string): DatabaseSync {
  if (sqliteInstance) return sqliteInstance;
  const resolvedPath = customPath ?? path.resolve(process.cwd(), env.LOCAL_DB_PATH);
  if (resolvedPath !== ":memory:") {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }
  const db = new DatabaseSync(resolvedPath);
  applySqliteSchema(db);
  sqliteInstance = db;
  return db;
}

export function resetDbForTests(dbPath = ":memory:"): DatabaseSync {
  if (sqliteInstance) {
    try {
      sqliteInstance.close();
    } catch {
      // ignore close errors during test reset
    }
    sqliteInstance = null;
  }
  return getDb(dbPath);
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (env.STORAGE_BACKEND !== "supabase") return null;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  if (!supabaseAdmin) {
    supabaseAdmin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabaseAdmin;
}

export function getUploadsRoot(): string {
  const dir = path.resolve(process.cwd(), env.LOCAL_UPLOADS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
