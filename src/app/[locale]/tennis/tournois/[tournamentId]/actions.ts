"use server";

import { revalidatePath } from "next/cache";
import { getAuthUser } from "@/lib/supabase/server";
import { getClock } from "@/lib/clock";
import { createAdminClient, createClient } from "@/tennis/lib/supabase/server";
import { cardPlayableRound } from "@/tennis/lib/scoring/cards";
import { isGeantEligible, isPepiteEligible } from "@/tennis/lib/scoring/tournament";
import type { Round } from "@/tennis/lib/scoring/rules";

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

export type PlayCardResult = { ok: true } | { ok: false; error: "auth" | "locked" | "noPick" | "target" | "unknown" };

/**
 * Joue (ou déplace) sa carte du tour sur un match de ce tour, avant la fermeture du tour (« à
 * confirmer » : le règlement dit « avant le début du match », l'heure de chaque match n'étant pas
 * saisie on prend celle du tour). Carte posée sur un match annulé (forfait) : rendue, rejouable sur
 * un autre match du tour pas encore joué. Écriture côté serveur (les cartes ne sont pas modifiables
 * directement par les joueurs).
 */
export async function playCard(cardId: string, matchId: string, targetUserId: string | null): Promise<PlayCardResult> {
  const {
    data: { user },
  } = await getAuthUser();
  if (!user || user.is_anonymous) return { ok: false, error: "auth" };
  const admin = createAdminClient();
  const { now } = await getClock();

  const { data: card } = await admin.from("cards").select("id, user_id, tournament_id, earned_round, card_type, played_match_id").eq("id", cardId).maybeSingle();
  if (!card || card.user_id !== user.id) return { ok: false, error: "unknown" };
  const playRound = cardPlayableRound(card.earned_round as Round);
  const { data: match } = await admin.from("matches").select("id, tournament_id, draw, round, winner_id").eq("id", matchId).maybeSingle();
  if (!playRound || !match || match.tournament_id !== card.tournament_id || match.round !== playRound) return { ok: false, error: "unknown" };

  const { data: roundRow } = await admin
    .from("rounds")
    .select("locks_at")
    .eq("tournament_id", match.tournament_id)
    .eq("draw", match.draw)
    .eq("round", match.round)
    .maybeSingle();
  const roundOpen = !!roundRow && new Date(roundRow.locks_at).getTime() > now.getTime();
  let replayAfterWalkover = false;
  if (card.played_match_id) {
    const { data: current } = await admin.from("matches").select("outcome").eq("id", card.played_match_id).maybeSingle();
    replayAfterWalkover = current?.outcome === "walkover";
  }
  if (!(roundOpen || (replayAfterWalkover && !match.winner_id))) return { ok: false, error: "locked" };

  if (card.card_type === "sabotage") {
    if (!targetUserId || targetUserId === user.id) return { ok: false, error: "target" };
  } else {
    const { data: pick } = await admin.from("match_predictions").select("user_id").eq("user_id", user.id).eq("match_id", matchId).maybeSingle();
    if (!pick) return { ok: false, error: "noPick" };
  }
  const { error } = await admin
    .from("cards")
    .update({ played_match_id: matchId, target_user_id: card.card_type === "sabotage" ? targetUserId : null, played_at: now.toISOString() })
    .eq("id", cardId);
  if (error) return { ok: false, error: "unknown" };
  revalidatePath(`/[locale]/tennis/tournois/${card.tournament_id}`, "page");
  return { ok: true };
}

export interface TournamentPicksInput {
  draws: Record<"M" | "W", { winner: string | null; odds: (string | null)[]; pepite: string | null; geant: string | null }>;
  nation: string | null;
}

export type SaveTournamentPicksResult = { ok: true } | { ok: false; error: "auth" | "locked" | "invalid" | "unknown"; detail?: string };

/**
 * Pronos du tournoi (avant son premier match) : par tableau, vainqueur, 3 joueurs à cotes, Pépite
 * (non tête de série) et Géant (tête de série 1 à 8) ; nation favorite pour les deux tableaux.
 * Les règles d'accès de la base refusent tout changement après la fermeture.
 */
export async function saveTournamentPicks(tournamentId: string, input: TournamentPicksInput): Promise<SaveTournamentPicksResult> {
  const {
    data: { user },
  } = await getAuthUser();
  if (!user || user.is_anonymous) return { ok: false, error: "auth" };
  const supabase = createClient();
  const { data: entries } = await supabase.from("entries").select("player_id, draw, seed, players(nation_code)").eq("tournament_id", tournamentId);
  const entryOf = new Map(((entries ?? []) as any[]).map((e) => [e.player_id as string, e]));
  const rows: Array<{ user_id: string; tournament_id: string; draw: "M" | "W"; kind: string; slot: number; player_id: string }> = [];
  for (const draw of ["M", "W"] as const) {
    const d = input.draws[draw];
    const inDraw = (id: string | null) => !!id && entryOf.get(id)?.draw === draw;
    const add = (kind: string, slot: number, id: string | null) => {
      if (id) rows.push({ user_id: user.id, tournament_id: tournamentId, draw, kind, slot, player_id: id });
    };
    for (const id of [d.winner, ...d.odds, d.pepite, d.geant]) if (id && !inDraw(id)) return { ok: false, error: "invalid" };
    const odds = d.odds.filter((x): x is string => !!x);
    if (new Set(odds).size !== odds.length) return { ok: false, error: "invalid", detail: "oddsTwice" };
    if (d.pepite && !isPepiteEligible(entryOf.get(d.pepite)?.seed)) return { ok: false, error: "invalid", detail: "pepite" };
    if (d.geant && !isGeantEligible(entryOf.get(d.geant)?.seed)) return { ok: false, error: "invalid", detail: "geant" };
    add("winner", 1, d.winner);
    d.odds.forEach((id, i) => add("odds", i + 1, id));
    add("pepite", 1, d.pepite);
    add("geant", 1, d.geant);
  }

  const { data: locked } = await supabase.rpc("picks_locked", { p_tournament_id: tournamentId });
  if (locked) return { ok: false, error: "locked" };
  const { error: deleteError } = await supabase.from("tournament_predictions").delete().eq("user_id", user.id).eq("tournament_id", tournamentId);
  if (deleteError) return { ok: false, error: "unknown" };
  if (rows.length > 0) {
    const { error } = await supabase.from("tournament_predictions").insert(rows);
    if (error) return { ok: false, error: /row-level security/i.test(error.message) ? "locked" : "unknown" };
  }
  if (input.nation) {
    const { error } = await supabase
      .from("nation_picks")
      .upsert({ user_id: user.id, tournament_id: tournamentId, nation_code: input.nation, submitted_at: new Date().toISOString() }, { onConflict: "user_id,tournament_id" });
    if (error) return { ok: false, error: /row-level security/i.test(error.message) ? "locked" : "unknown" };
  }
  revalidatePath(`/[locale]/tennis/tournois/${tournamentId}`, "layout");
  return { ok: true };
}
