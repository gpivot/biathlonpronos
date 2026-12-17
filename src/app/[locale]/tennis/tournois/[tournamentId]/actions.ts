"use server";

import { revalidatePath } from "next/cache";
import { getAuthUser } from "@/lib/supabase/server";
import { createClient } from "@/tennis/lib/supabase/server";

export type SavePicksResult = { ok: true; saved: number } | { ok: false; error: "auth" | "locked" | "unknown" };

/**
 * Enregistre les pronos d'un tour (un choix par match). Les règles d'accès de la base refusent
 * tout prono sur un tour déjà commencé ; le joueur choisi doit être l'un des deux du match.
 */
export async function saveMatchPicks(tournamentId: string, picks: { matchId: string; pickedId: string }[]): Promise<SavePicksResult> {
  const {
    data: { user },
  } = await getAuthUser();
  if (!user || user.is_anonymous) return { ok: false, error: "auth" };
  if (picks.length === 0) return { ok: true, saved: 0 };

  const supabase = createClient();
  const { data: matches, error: matchError } = await supabase
    .from("matches")
    .select("id, player1_id, player2_id")
    .eq("tournament_id", tournamentId)
    .in(
      "id",
      picks.map((p) => p.matchId)
    );
  if (matchError) return { ok: false, error: "unknown" };
  const valid = new Map((matches ?? []).map((m) => [m.id as string, [m.player1_id, m.player2_id] as (string | null)[]]));
  const rows = picks
    .filter((p) => valid.get(p.matchId)?.includes(p.pickedId))
    .map((p) => ({ user_id: user.id, match_id: p.matchId, picked_id: p.pickedId, submitted_at: new Date().toISOString() }));
  if (rows.length === 0) return { ok: true, saved: 0 };

  const { error } = await supabase.from("match_predictions").upsert(rows, { onConflict: "user_id,match_id" });
  if (error) return { ok: false, error: /row-level security/i.test(error.message) ? "locked" : "unknown" };
  revalidatePath(`/[locale]/tennis/tournois/${tournamentId}`, "page");
  return { ok: true, saved: rows.length };
}
