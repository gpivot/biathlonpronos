"use server";

import { revalidatePath } from "next/cache";
import { getAuthUser } from "@/lib/supabase/server";
import { createClient } from "@/rugby/lib/supabase/server";
import { outcomesFor, sanitizeOdds, type Outcome } from "@/teamsport/lib/scoring";
import { CONFIG } from "@/rugby/lib/match";

export type SaveResult = { ok: true } | { ok: false; error: "auth" | "locked" | "invalid" | "unknown" };

const rlsError = (message: string): SaveResult => ({ ok: false, error: /row-level security/i.test(message) ? "locked" : "unknown" });

/**
 * Prono d'un match : une issue cotée, un joueur du match (facultatif, parmi les joueurs proposés)
 * et, sur un match « score parfait », le total de l'équipe gagnante. Refusé par la base après le
 * coup d'envoi.
 */
export async function saveMatchPick(matchId: string, outcome: string, playerId: string | null, winnerScore: number | null): Promise<SaveResult> {
  const {
    data: { user },
  } = await getAuthUser();
  if (!user || user.is_anonymous) return { ok: false, error: "auth" };
  if (!outcomesFor(CONFIG).includes(outcome as Outcome)) return { ok: false, error: "invalid" };
  if (winnerScore != null && (!Number.isInteger(winnerScore) || winnerScore < 0 || winnerScore > 200)) return { ok: false, error: "invalid" };

  const supabase = createClient();
  const { data: match } = await supabase.from("matches").select("id, perfect_score, odds").eq("id", matchId).maybeSingle();
  if (!match || sanitizeOdds(match.odds)[outcome as Outcome] == null) return { ok: false, error: "invalid" };
  if (playerId) {
    const { data: mp } = await supabase.from("match_players").select("player_id").eq("match_id", matchId).eq("player_id", playerId).maybeSingle();
    if (!mp) return { ok: false, error: "invalid" };
  }
  const row = {
    user_id: user.id,
    match_id: matchId,
    outcome,
    player_id: playerId,
    winner_score: match.perfect_score ? winnerScore : null,
    submitted_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("predictions").upsert(row, { onConflict: "user_id,match_id" });
  if (error) return rlsError(error.message);
  revalidatePath(`/[locale]/rugby/match/${matchId}`, "page");
  return { ok: true };
}

/** Prono du tournoi : vainqueur et équipe favorite, parmi les équipes engagées. */
export async function saveCompetitionPick(competitionId: string, winnerTeamId: string | null, favoriteTeamId: string | null): Promise<SaveResult> {
  const {
    data: { user },
  } = await getAuthUser();
  if (!user || user.is_anonymous) return { ok: false, error: "auth" };
  if (!winnerTeamId && !favoriteTeamId) return { ok: false, error: "invalid" };
  const supabase = createClient();
  const ids = [winnerTeamId, favoriteTeamId].filter((x): x is string => !!x);
  const { data: entered } = await supabase.from("competition_teams").select("team_id").eq("competition_id", competitionId).in("team_id", ids);
  if (new Set((entered ?? []).map((e) => e.team_id)).size !== new Set(ids).size) return { ok: false, error: "invalid" };
  const { error } = await supabase.from("competition_predictions").upsert(
    { user_id: user.id, competition_id: competitionId, winner_team_id: winnerTeamId, favorite_team_id: favoriteTeamId, submitted_at: new Date().toISOString() },
    { onConflict: "user_id,competition_id" }
  );
  if (error) return rlsError(error.message);
  revalidatePath(`/[locale]/rugby/competition/${competitionId}`, "page");
  return { ok: true };
}
