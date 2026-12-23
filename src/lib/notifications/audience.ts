import type { SupabaseClient } from "@supabase/supabase-js";
import { listAuthUsers } from "../admin/authUsers";
import { fetchAll } from "../admin/fetchAll";
import { isSport, type Sport } from "../../config/sport";

/**
 * Destinataires d'une nouvelle envoyée depuis /admin/notifications (23/12/2026) :
 * - `sports` : seulement les joueurs qui figurent dans le classement d'au moins un des sports cochés ;
 * - `all` : envoi global, à tous les comptes, seulement si la case « globale » est cochée ;
 * - `me` : l'admin seul, pour un test.
 */
export type NewsAudience = { type: "me" } | { type: "all" } | { type: "sports"; sports: Sport[] };

/** Vérifie ce qu'envoie le formulaire. Sans choix valable : null, jamais « tout le monde » par défaut. */
export function parseAudience(raw: unknown): NewsAudience | null {
  const value = raw as { type?: unknown; sports?: unknown } | null | undefined;
  if (value?.type === "me" || value?.type === "all") return { type: value.type };
  if (value?.type !== "sports" || !Array.isArray(value.sports) || value.sports.length === 0) return null;
  if (!value.sports.every((s) => typeof s === "string" && isSport(s))) return null;
  return { type: "sports", sports: [...new Set(value.sports as Sport[])] };
}

/** Sport unique visé (couleurs, nom et lien du message), sinon null. */
export function audienceSport(audience: NewsAudience): Sport | null {
  return audience.type === "sports" && audience.sports.length === 1 ? audience.sports[0] : null;
}

/** Lien du message : ouvre l'univers du sport visé, quel que soit le dernier sport ouvert par le joueur. */
export function withSport(url: string, sport: Sport | null): string {
  if (!sport || /[?&]sport=/.test(url)) return url;
  const [path, hash] = url.split("#", 2);
  return `${path}${path.includes("?") ? "&" : "?"}sport=${sport}${hash === undefined ? "" : `#${hash}`}`;
}

/**
 * Joueurs classés dans au moins un de ces sports. Même règle que le classement
 * (getRegisteredPlayers) : inscrits à ce sport (player_sports), sans les invités anonymes ni les
 * invités « e-mail seulement ».
 */
export async function loadRankedPlayerIds(admin: SupabaseClient, sports: Sport[]): Promise<Set<string>> {
  const [rows, users] = await Promise.all([
    fetchAll<{ id: string }>((from, to) =>
      admin
        .from("profiles")
        .select("id, player_sports!inner(sport)")
        .eq("signup_pending", false)
        .in("player_sports.sport", sports)
        .order("id")
        .range(from, to)
    ),
    listAuthUsers(admin),
  ]);
  const anonymous = new Set(users.filter((u) => u.is_anonymous).map((u) => u.id));
  return new Set(rows.map((row) => row.id).filter((id) => !anonymous.has(id)));
}

export interface NewsRecipients {
  /** Joueurs ayant au moins un téléphone inscrit et « Nouvelles du jeu » allumé. */
  push: string[];
  /** Joueurs ayant accepté les nouvelles par e-mail. */
  email: string[];
}

export async function loadNewsRecipients(admin: SupabaseClient, audience: Exclude<NewsAudience, { type: "me" }>): Promise<NewsRecipients> {
  const [ranked, tokens, preferences] = await Promise.all([
    audience.type === "sports" ? loadRankedPlayerIds(admin, audience.sports) : null,
    fetchAll<{ user_id: string }>((from, to) => admin.from("push_tokens").select("user_id").order("token").range(from, to)),
    fetchAll<{ user_id: string; news_push: boolean; news_email: boolean }>((from, to) =>
      admin.from("notification_preferences").select("user_id, news_push, news_email").order("user_id").range(from, to)
    ),
  ]);
  const targeted = (id: string) => ranked === null || ranked.has(id);
  const pushOff = new Set(preferences.filter((p) => !p.news_push).map((p) => p.user_id));
  return {
    push: [...new Set(tokens.map((t) => t.user_id))].filter((id) => targeted(id) && !pushOff.has(id)),
    email: preferences.filter((p) => p.news_email && targeted(p.user_id)).map((p) => p.user_id),
  };
}
