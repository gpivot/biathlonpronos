import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Ligue avec une étape de départ (migration 0056, ligue « Grand Bornand 2K26 ») : seules les étapes
 * commençant à partir de l'étape de départ comptent, tous les membres y partent de zéro. Le
 * classement général et les autres ligues ne changent pas.
 */

export interface LeagueStart {
  stageId: string;
  location: string;
  startsOn: string;
}

/** Étapes prises en compte par une ligue : toutes si pas d'étape de départ. */
export function stagesFromLeagueStart<T extends { starts_on: string }>(stages: T[], start: LeagueStart | null): T[] {
  if (!start) return stages;
  return stages.filter((s) => s.starts_on >= start.startsOn);
}

/** Étape de départ d'une ligue (null : la ligue compte toute la saison). */
export async function getLeagueStart(supabase: SupabaseClient, leagueId: string): Promise<LeagueStart | null> {
  const { data, error } = await supabase
    .from("leagues")
    .select("start_stage_id, stages:start_stage_id(id, location, starts_on)")
    .eq("id", leagueId)
    .maybeSingle();
  // Avant la migration 0056 la colonne n'existe pas : la ligue compte toute la saison.
  if (error || !data) return null;
  const stage = (data as any).stages;
  return stage ? { stageId: stage.id, location: stage.location, startsOn: stage.starts_on } : null;
}

/** Points de chaque membre dans la ligue, depuis son étape de départ (fonction SQL league_points). */
export async function getLeagueStartTotals(supabase: SupabaseClient, leagueId: string): Promise<Map<string, number>> {
  const { data, error } = await supabase.rpc("league_points", { p_league_id: leagueId });
  if (error) console.error("getLeagueStartTotals:", error.message);
  return new Map(
    ((data ?? []) as any[]).map((r) => [r.user_id as string, Math.round(Number(r.points) * 10) / 10])
  );
}
