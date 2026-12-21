import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/admin/fetchAll";
import { cardsForRound } from "../scoring/cards";
import { FINAL_ROUND, type Draw, type Round } from "../scoring/rules";
import { scoreTournamentPicks, type ScoredMatch } from "../tournamentScoring";

/** Réécrit les points des pronos du tournoi (tout sauf les matchs) à partir des résultats saisis. */
export async function recomputeTournamentLedger(admin: SupabaseClient, tournamentId: string): Promise<void> {
  const [matches, entries, picks, nations] = await Promise.all([
    fetchAll<any>((from, to) =>
      admin.from("matches").select("draw, round, player1_id, player2_id, winner_id, outcome, finished_at").eq("tournament_id", tournamentId).order("id").range(from, to)
    ),
    fetchAll<any>((from, to) =>
      admin.from("entries").select("player_id, draw, seed, odds, players(nation_code)").eq("tournament_id", tournamentId).order("player_id").range(from, to)
    ),
    fetchAll<any>((from, to) =>
      admin.from("tournament_predictions").select("user_id, draw, kind, slot, player_id").eq("tournament_id", tournamentId).order("user_id").range(from, to)
    ),
    fetchAll<any>((from, to) => admin.from("nation_picks").select("user_id, nation_code").eq("tournament_id", tournamentId).order("user_id").range(from, to)),
  ]);
  const rows = scoreTournamentPicks(
    matches.map<ScoredMatch>((m) => ({
      draw: m.draw,
      round: m.round,
      player1Id: m.player1_id,
      player2Id: m.player2_id,
      winnerId: m.winner_id,
      outcome: m.outcome,
      finishedAt: m.finished_at,
    })),
    entries.map((e) => ({ playerId: e.player_id, draw: e.draw, seed: e.seed, odds: e.odds, nation: e.players?.nation_code ?? null })),
    picks.map((p) => ({ userId: p.user_id, draw: p.draw, kind: p.kind, slot: p.slot, playerId: p.player_id })),
    nations.map((n) => ({ userId: n.user_id, nation: n.nation_code }))
  );
  const { error } = await admin.from("score_ledger").delete().eq("tournament_id", tournamentId).neq("source", "match");
  if (error) throw new Error(error.message);
  for (let i = 0; i < rows.length; i += 500) {
    const { error: insertError } = await admin
      .from("score_ledger")
      .insert(rows.slice(i, i + 500).map((r) => ({ ...r, tournament_id: tournamentId })));
    if (insertError) throw new Error(insertError.message);
  }
}

/**
 * Cartes du tour : dès que tous les matchs du tour sont joués dans les deux tableaux, chaque joueur
 * ayant pronostiqué sur ce tour reçoit sa carte selon son classement aux points du tour. Les cartes
 * pas encore jouées sont recalculées si un résultat du tour est corrigé. Renvoie le nombre de cartes.
 */
/** Tous les matchs du tour sont joués, dans les deux tableaux ? Renvoie leurs ids, sinon null. */
export async function completedRoundMatchIds(admin: SupabaseClient, tournamentId: string, round: Round): Promise<string[] | null> {
  const expected = 2 ** (FINAL_ROUND - round);
  const { data: matches, error } = await admin.from("matches").select("id, draw, winner_id").eq("tournament_id", tournamentId).eq("round", round);
  if (error) throw new Error(error.message);
  for (const draw of ["M", "W"] as Draw[]) {
    const own = (matches ?? []).filter((m) => m.draw === draw);
    if (own.length < expected || own.some((m) => !m.winner_id)) return null;
  }
  return (matches ?? []).map((m) => m.id);
}

export async function distributeRoundCards(admin: SupabaseClient, tournamentId: string, round: Round): Promise<number | null> {
  if (round >= FINAL_ROUND) return null;
  const ids = await completedRoundMatchIds(admin, tournamentId, round);
  if (!ids) return null;
  const picks = await fetchAll<{ user_id: string }>((from, to) =>
    admin.from("match_predictions").select("user_id").in("match_id", ids).order("user_id").range(from, to)
  );
  const ledger = await fetchAll<{ user_id: string; points: number }>((from, to) =>
    admin.from("score_ledger").select("user_id, points").eq("tournament_id", tournamentId).eq("source", "match").eq("round", round).order("id").range(from, to)
  );
  const roundPoints = new Map<string, number>();
  for (const p of picks) roundPoints.set(p.user_id, 0);
  for (const l of ledger) roundPoints.set(l.user_id, (roundPoints.get(l.user_id) ?? 0) + l.points);
  const cards = cardsForRound(round, roundPoints);

  const { error: deleteError } = await admin
    .from("cards")
    .delete()
    .eq("tournament_id", tournamentId)
    .eq("earned_round", round)
    .is("played_match_id", null);
  if (deleteError) throw new Error(deleteError.message);
  const rows = [...cards].map(([userId, type]) => ({ user_id: userId, tournament_id: tournamentId, earned_round: round, card_type: type }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error: insertError } = await admin
      .from("cards")
      .upsert(rows.slice(i, i + 500), { onConflict: "user_id,tournament_id,earned_round", ignoreDuplicates: true });
    if (insertError) throw new Error(insertError.message);
  }
  return rows.length;
}
