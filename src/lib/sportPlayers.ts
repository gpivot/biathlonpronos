import type { SupabaseClient } from "@supabase/supabase-js";
import { SPORT } from "../config/sport";
import { fetchAll } from "./admin/fetchAll";

/**
 * Comptes qui jouent à ce sport (table player_sports, migration 0059). Les autres comptes de la
 * base (un joueur seulement inscrit au vélo, par exemple) ne sont ni classés ni notifiés ici.
 */
export async function loadSportPlayerIds(client: SupabaseClient, sport: string = SPORT): Promise<Set<string>> {
  const rows = await fetchAll<{ user_id: string }>((from, to) =>
    client.from("player_sports").select("user_id").eq("sport", sport).order("user_id").range(from, to)
  );
  return new Set(rows.map((row) => row.user_id));
}
