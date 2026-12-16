import type { SupabaseClient } from "@supabase/supabase-js";
import { createBrowserClient } from "@supabase/ssr";

/**
 * Client Supabase pour les Client Components ("use client").
 * Utilise la clé anon — respecte les policies RLS définies dans
 * supabase/migrations/0001_init.sql.
 */
/**
 * Clients du schéma velo (migration 0060). Typés comme le client par défaut : les données ne sont
 * pas typées dans ce projet, seul le schéma interrogé change.
 */
export function createClient(): SupabaseClient {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { db: { schema: "velo" } }
  ) as unknown as SupabaseClient;
}
