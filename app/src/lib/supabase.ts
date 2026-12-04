// Server-side Supabase client (service role).
//
// IMPORTANT: This module must NEVER be imported from client components.
// The service role key bypasses RLS and must stay on the server.
//
// All database access in this project goes through server-side API routes.
// The browser never holds a Supabase client and no anon key is exposed.
//
// Privacy model: the only rows we write are anonymous metrics and structured
// judge scores. Raw assessment inputs and generated reports are never persisted
// server-side.

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { getEnv } from "./env";

/**
 * The private storage bucket an administrator's knowledge-base upload waits in
 * until its text is read. supabase/migrations/001 creates it under this name.
 */
export const KNOWLEDGE_UPLOADS_BUCKET = "knowledge-uploads";

let cachedClient: SupabaseClient | null = null;

/**
 * Get the shared server-side Supabase client, initializing it lazily on
 * first use. Throws if the required env vars are missing so misconfiguration
 * fails loud rather than silently dropping data.
 */
export function getSupabase(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const env = getEnv();
  const url = env.SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Supabase is not configured. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set."
    );
  }

  cachedClient = createClient(url, serviceRoleKey, {
    auth: {
      // Server-side only — no session persistence or auto-refresh needed.
      persistSession: false,
      autoRefreshToken: false,
    },
    db: {
      schema: "public",
    },
  });

  return cachedClient;
}

/**
 * Returns true if Supabase env vars are present. Use this to decide whether
 * to attempt writes in paths where a missing DB should be non-fatal (e.g.,
 * local dev without Supabase configured).
 */
export function isSupabaseConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}
