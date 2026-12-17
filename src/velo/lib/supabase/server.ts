import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";

/**
 * Client Supabase pour les Server Components / Route Handlers.
 * Lit et écrit la session dans les cookies Next.js. Utilise la clé anon —
 * respecte les policies RLS (l'utilisateur ne voit que ses propres données
 * privées : pronostics, cartes bonus, etc.).
 */
/**
 * Clients du schéma velo (migration 0060). Typés comme le client par défaut : les données ne sont
 * pas typées dans ce projet, seul le schéma interrogé change.
 */
export function createClient(): SupabaseClient {
  const cookieStore = cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      db: { schema: "velo" },
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value, ...options });
          } catch {
            // Appelé depuis un Server Component : ignoré si un middleware
            // rafraîchit déjà la session (cf. doc @supabase/ssr).
          }
        },
        remove(name: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value: "", ...options });
          } catch {
            // idem
          }
        },
      },
    }
  ) as unknown as SupabaseClient;
}

/**
 * Joueur connecté pour la requête en cours. `auth.getUser()` interroge le serveur d'auth de
 * Supabase (un aller-retour réseau) : mis en cache pour la requête, il n'est fait qu'une fois
 * même si la page, l'horloge et la barre de navigation le demandent chacune.
 */
export const getAuthUser = cache(() => createClient().auth.getUser());

/**
 * Client "admin" — clé service_role, contourne RLS. Réservé au back-office
 * (saisie de résultats, réévaluation des cotes) exécuté côté serveur
 * uniquement. Ne jamais importer ce module depuis un Client Component.
 */
export function createAdminClient(): SupabaseClient {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.TEST_SUPABASE_URL ? process.env.TEST_SUPABASE_SERVICE_ROLE_KEY : process.env.SUPABASE_SERVICE_ROLE_KEY)!,
    { auth: { persistSession: false }, db: { schema: "velo" } }
  ) as unknown as SupabaseClient;
}
