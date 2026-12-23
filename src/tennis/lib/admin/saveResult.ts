import type { SupabaseClient } from "@supabase/supabase-js";
import type { Draw, Round } from "../scoring/rules";
import { completedRoundMatchIds, distributeRoundCards, recomputeTournamentLedger } from "./tournamentLedger";
import { nextMatchSlot, scoreMatchPicks, validateResult, type LedgerPick, type ResultInput } from "./results";

/**
 * Enregistre (ou efface) le résultat d'un match : score, vainqueur placé dans le match du tour
 * suivant, puis points de tous les pronos du match réécrits dans tennis.score_ledger.
 * Client service_role (schéma tennis) obligatoire.
 */
export async function saveMatchResult(
  admin: SupabaseClient,
  matchId: string,
  input: ResultInput | null,
  /** « Maintenant » de l'admin (horloge simulée comprise) : heure de fin du match, pour le Géant. */
  now: Date = new Date()
): Promise<{ scored: number; cards: number | null; roundComplete: boolean }> {
  const { data: match, error } = await admin
    .from("matches")
    .select("id, tournament_id, draw, round, position, player1_id, player2_id, winner_id, finished_at")
    .eq("id", matchId)
    .single();
  if (error || !match) throw new Error("Match introuvable.");
  if (!match.player1_id || !match.player2_id) throw new Error("Les deux joueurs du match ne sont pas encore connus.");
  const draw = match.draw as Draw;
  const round = match.round as Round;

  if (input) {
    const invalid = validateResult(draw, input);
    if (invalid) throw new Error(invalid);
  }
  const winnerId = input ? (input.winner === 1 ? match.player1_id : match.player2_id) : null;

  // Le vainqueur change alors que le match suivant est déjà joué : on refuse (il faudrait tout défaire).
  const next = nextMatchSlot(round, match.position);
  if (next && match.winner_id && match.winner_id !== winnerId) {
    const { data: nextMatch } = await admin
      .from("matches")
      .select("winner_id")
      .eq("tournament_id", match.tournament_id)
      .eq("draw", draw)
      .eq("round", next.round)
      .eq("position", next.position)
      .maybeSingle();
    if (nextMatch?.winner_id) throw new Error("Le match suivant a déjà un résultat : efface-le d'abord.");
  }

  const { error: updateError } = await admin
    .from("matches")
    .update({
      winner_id: winnerId,
      outcome: input?.outcome ?? null,
      sets1: input && input.outcome !== "walkover" ? input.sets1 : null,
      sets2: input && input.outcome !== "walkover" ? input.sets2 : null,
      finished_at: input ? (match.finished_at ?? now.toISOString()) : null,
    })
    .eq("id", matchId);
  if (updateError) throw new Error(updateError.message);

  if (next) {
    const { error: nextError } = await admin.from("matches").upsert(
      {
        tournament_id: match.tournament_id,
        draw,
        round: next.round,
        position: next.position,
        [next.slot === 1 ? "player1_id" : "player2_id"]: winnerId,
      },
      { onConflict: "tournament_id,draw,round,position" }
    );
    if (nextError) throw new Error(nextError.message);
  }

  const { error: deleteError } = await admin.from("score_ledger").delete().eq("match_id", matchId);
  if (deleteError) throw new Error(deleteError.message);
  if (!input) {
    await recomputeTournamentLedger(admin, match.tournament_id);
    return { scored: 0, cards: null, roundComplete: false };
  }

  const [{ data: picks }, { data: cards }, { data: entries }] = await Promise.all([
    admin.from("match_predictions").select("user_id, picked_id").eq("match_id", matchId),
    admin.from("cards").select("user_id, card_type, target_user_id").eq("played_match_id", matchId),
    admin.from("entries").select("player_id, seed").eq("tournament_id", match.tournament_id).in("player_id", [match.player1_id, match.player2_id]),
  ]);
  const cardByUser = new Map<string, "triple" | "double" | "assurance">();
  const sabotaged = new Set<string>();
  for (const c of cards ?? []) {
    if (c.card_type === "sabotage") {
      if (c.target_user_id) sabotaged.add(c.target_user_id);
    } else cardByUser.set(c.user_id, c.card_type);
  }
  const seedOf = (id: string) => (entries ?? []).find((e) => e.player_id === id)?.seed ?? null;
  const ledgerPicks: LedgerPick[] = (picks ?? []).map((p) => ({
    userId: p.user_id,
    pickedId: p.picked_id,
    card: cardByUser.get(p.user_id) ?? null,
    sabotaged: sabotaged.has(p.user_id),
  }));
  const rows = scoreMatchPicks(
    { draw, round, player1Id: match.player1_id, player2Id: match.player2_id, seed1: seedOf(match.player1_id), seed2: seedOf(match.player2_id) },
    input,
    ledgerPicks
  );
  if (rows.length > 0) {
    const { error: insertError } = await admin.from("score_ledger").insert(
      rows.map((r) => ({ ...r, tournament_id: match.tournament_id, source: "match", match_id: matchId, draw, round }))
    );
    if (insertError) throw new Error(insertError.message);
  }
  await recomputeTournamentLedger(admin, match.tournament_id);
  const distributed = await distributeRoundCards(admin, match.tournament_id, round);
  const roundComplete = distributed != null || (await completedRoundMatchIds(admin, match.tournament_id, round)) != null;
  return { scored: rows.length, cards: distributed, roundComplete };
}
