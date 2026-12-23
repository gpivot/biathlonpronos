import type { SupabaseClient } from "@supabase/supabase-js";
import { VELO_SPORT } from "../../config/sport";
import { fetchAll } from "./admin/fetchAll";

/**
 * Comptes qui jouent au vélo (table commune public.player_sports, migration 0059). Un compte y
 * entre à l'inscription par VéloPronos ou à son premier pronostic vélo (migration 0060).
 */
export async function loadVeloPlayerIds(client: SupabaseClient): Promise<Set<string>> {
  const rows = await fetchAll<{ user_id: string }>((from, to) =>
    client.schema("public").from("player_sports").select("user_id").eq("sport", VELO_SPORT).order("user_id").range(from, to)
  );
  return new Set(rows.map((row) => row.user_id));
}
