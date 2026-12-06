import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cotes propres à une course (table race_odds, migration 0055) : aujourd'hui, la cote poursuite
 * recalculée après le sprint de l'étape (§4 du règlement : cote poursuite de base + 5 par tranche
 * de 20 s de retard). Elles remplacent, pour cette course seulement, la cote courante de la table
 * odds, qui reste la cote de base importée (CSV ou saisie dans l'admin) et n'est plus jamais
 * modifiée par le recalcul.
 */
export async function fetchRaceOddsOverrides(
  supabase: SupabaseClient,
  race: { id: string; format: string }
): Promise<Map<string, number>> {
  if (race.format !== "poursuite") return new Map();
  const { data } = await supabase.from("race_odds").select("athlete_id, value").eq("race_id", race.id);
  return new Map(((data ?? []) as { athlete_id: string; value: number }[]).map((r) => [r.athlete_id, r.value]));
}

/** Remplace la valeur des lignes de cotes (athlete_id, value) par la cote propre à la course, s'il y en a une. */
export function applyRaceOdds<T extends { athlete_id?: string | null; value: number }>(
  rows: T[],
  overrides: Map<string, number>
): T[] {
  if (overrides.size === 0) return rows;
  return rows.map((row) => {
    const value = row.athlete_id ? overrides.get(row.athlete_id) : undefined;
    return value == null ? row : { ...row, value };
  });
}
