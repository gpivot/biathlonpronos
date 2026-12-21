import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/admin/fetchAll";
import { sanitizeOdds } from "@/teamsport/lib/scoring";
import { buildCompetitionLedger, buildMatchLedger, type LedgerRow, type MatchPlayerRow, type PredictionRow } from "../ledger";
import { MATCH_COLUMNS, type Match } from "../match";

async function writeRows(admin: SupabaseClient, competitionId: string, rows: LedgerRow[]) {
  const now = new Date().toISOString();
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin
      .from("score_ledger")
      .insert(rows.slice(i, i + 500).map((r) => ({ ...r, competition_id: competitionId, computed_at: now })));
    if (error) throw new Error(error.message);
  }
}

/**
 * Recalcule les points d'un match (grand livre réécrit en entier : un score corrigé est pris en
 * compte), puis ceux du prono du tournoi, qui dépendent des victoires de l'équipe favorite.
 */
export async function scoreMatch(admin: SupabaseClient, matchId: string): Promise<{ rows: number }> {
  const { data: m, error } = await admin.from("matches").select(MATCH_COLUMNS).eq("id", matchId).single();
  if (error) throw new Error(error.message);
  const match = { ...(m as Match), odds: sanitizeOdds((m as Match).odds) };
  const [players, predictions] = await Promise.all([
    fetchAll<MatchPlayerRow>((from, to) => admin.from("match_players").select("player_id, odds, points_scored").eq("match_id", matchId).order("player_id").range(from, to)),
    fetchAll<PredictionRow>((from, to) =>
      admin.from("predictions").select("user_id, outcome, player_id, winner_score").eq("match_id", matchId).order("user_id").range(from, to)
    ),
  ]);
  const rows = buildMatchLedger(match, players, predictions);
  const { error: deleteError } = await admin.from("score_ledger").delete().eq("match_id", matchId);
  if (deleteError) throw new Error(deleteError.message);
  await writeRows(admin, match.competition_id, rows);
  await scoreCompetition(admin, match.competition_id);
  return { rows: rows.length };
}

/** Recalcule les lignes « competition » (vainqueur du tournoi, victoires de l'équipe favorite). */
export async function scoreCompetition(admin: SupabaseClient, competitionId: string): Promise<{ rows: number }> {
  const [{ data: comp, error }, { data: teams }, matches, picks] = await Promise.all([
    admin.from("competitions").select("winner_team_id").eq("id", competitionId).single(),
    admin.from("competition_teams").select("team_id, odds").eq("competition_id", competitionId),
    fetchAll<Pick<Match, "home_team_id" | "away_team_id" | "home_score" | "away_score">>((from, to) =>
      admin.from("matches").select("home_team_id, away_team_id, home_score, away_score").eq("competition_id", competitionId).order("id").range(from, to)
    ),
    fetchAll<{ user_id: string; winner_team_id: string | null; favorite_team_id: string | null }>((from, to) =>
      admin.from("competition_predictions").select("user_id, winner_team_id, favorite_team_id").eq("competition_id", competitionId).order("user_id").range(from, to)
    ),
  ]);
  if (error) throw new Error(error.message);
  const odds = new Map((teams ?? []).map((t) => [t.team_id as string, t.odds as number]));
  const rows = buildCompetitionLedger(matches, odds, comp.winner_team_id, picks);
  const { error: deleteError } = await admin.from("score_ledger").delete().eq("competition_id", competitionId).eq("kind", "competition");
  if (deleteError) throw new Error(deleteError.message);
  await writeRows(admin, competitionId, rows);
  return { rows: rows.length };
}
