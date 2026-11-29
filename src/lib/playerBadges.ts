import type { SupabaseClient } from "@supabase/supabase-js";
import { getCachedSharedBadges } from "./publicCache";
import { fetchAll } from "./admin/fetchAll";
import { addDays, parisDay } from "./weekStage";

/**
 * Pictos d'un joueur à côté de son pseudo (Classement, pop-up joueur), repris de VéloPronos :
 * dossard jaune du leader du général, dossard rouge des étapes gagnées, ⚡ bonus ×2 utilisés,
 * 🍾 courses gagnées (meilleur pronostiqueur), ⭐ pronos parfaits, ❄️ Pépite révélée. Le leader
 * dépend du classement affiché : il est passé à part.
 */
export interface PlayerBadges {
  x2Used: number;
  raceWins: number;
  /**
   * Étapes terminées gagnées (plus de points sur l'ensemble des courses de l'étape), hors la
   * dernière étape tant qu'elle est « fraîche » (voir `freshStageWin`) : dossard rouge en petit,
   * avec ce nombre, sur la 2e ligne de pictos.
   */
  stageWins: number;
  /** Identifiants des étapes gagnées (partie en cache, sans notion de date). */
  wonStageIds?: string[];
  /**
   * Vainqueur de la dernière étape terminée, jusqu'au lundi de la semaine de l'étape suivante :
   * dossard rouge à côté du pseudo (Guillaume, 29/11/2026).
   */
  freshStageWin?: boolean;
  /** Courses où le joueur a réussi le Prono parfait. */
  perfectPicks: number;
  pepites: number;
  /** Sexe des Pépites révélées (F, H), pour les mini ♀/♂ à droite du ❄️. */
  pepiteSexes?: ("F" | "H")[];
}

export const X2_PER_SEASON = 3;

export const NO_BADGES: PlayerBadges = { x2Used: 0, raceWins: 0, stageWins: 0, perfectPicks: 0, pepites: 0 };

/**
 * Partie pure (testée) : victoires de course par joueur. Le vainqueur d'une course est le joueur
 * qui y marque le plus de points (ex æquo : tous vainqueurs), à condition d'en marquer.
 */
export function countRaceWins(ledger: { userId: string; raceId: string | null; points: number }[]): Map<string, number> {
  const totals = new Map<string, Map<string, number>>();
  for (const row of ledger) {
    if (!row.raceId) continue;
    const byUser = totals.get(row.raceId) ?? new Map<string, number>();
    byUser.set(row.userId, (byUser.get(row.userId) ?? 0) + Number(row.points));
    totals.set(row.raceId, byUser);
  }
  const wins = new Map<string, number>();
  for (const byUser of Array.from(totals.values())) {
    const best = Math.max(...Array.from(byUser.values()));
    if (!(best > 0)) continue;
    for (const [userId, points] of Array.from(byUser)) {
      if (points === best) wins.set(userId, (wins.get(userId) ?? 0) + 1);
    }
  }
  return wins;
}

/**
 * Partie pure (testée) : étapes gagnées par joueur. Seules les étapes terminées (toutes leurs
 * courses notées) comptent ; le vainqueur est le joueur qui marque le plus de points sur
 * l'ensemble de leurs courses (ex æquo : tous vainqueurs), à condition d'en marquer.
 */
export function countStageWins(
  ledger: { userId: string; raceId: string | null; points: number }[],
  races: { id: string; stageId: string; finished: boolean }[]
): Map<string, number> {
  const wins = new Map<string, number>();
  for (const winners of Array.from(stageWinners(ledger, races).values())) {
    for (const userId of Array.from(winners)) wins.set(userId, (wins.get(userId) ?? 0) + 1);
  }
  return wins;
}

/**
 * Partie pure (testée) : vainqueur(s) de chaque étape terminée (même règle que `countStageWins`).
 * Les points des questions bonus d'une course y sont passés avec l'identifiant de leur course,
 * comme dans le classement « Par étapes ».
 */
export function stageWinners(
  ledger: { userId: string; raceId: string | null; points: number }[],
  races: { id: string; stageId: string; finished: boolean }[]
): Map<string, Set<string>> {
  const stageOfRace = new Map(races.map((r) => [r.id, r.stageId]));
  const finishedStages = new Set(races.map((r) => r.stageId));
  for (const r of races) if (!r.finished) finishedStages.delete(r.stageId);
  const totals = new Map<string, Map<string, number>>();
  for (const row of ledger) {
    const stageId = row.raceId ? stageOfRace.get(row.raceId) : undefined;
    if (!stageId || !finishedStages.has(stageId)) continue;
    const byUser = totals.get(stageId) ?? new Map<string, number>();
    byUser.set(row.userId, (byUser.get(row.userId) ?? 0) + Number(row.points));
    totals.set(stageId, byUser);
  }
  const winners = new Map<string, Set<string>>();
  for (const [stageId, byUser] of Array.from(totals)) {
    const best = Math.max(...Array.from(byUser.values()));
    if (!(best > 0)) continue;
    winners.set(stageId, new Set(Array.from(byUser).filter(([, p]) => p === best).map(([userId]) => userId)));
  }
  return winners;
}

/** Lundi (jour de Paris) de la semaine d'un jour donné ("2026-12-03" → "2026-11-30"). */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

/**
 * Partie pure (testée) : étape dont le vainqueur porte encore le dossard rouge à côté du pseudo.
 * C'est la dernière étape comptée et terminée, jusqu'au lundi de la semaine de l'étape comptée
 * suivante (ensuite, ce dossard passe en petit sur la 2e ligne de pictos). null : aucune.
 */
export function pickFreshStageId(
  stages: { id: string; startsOn: string; countsInStandings: boolean; finished: boolean }[],
  now: Date
): string | null {
  const counted = stages.filter((s) => s.countsInStandings).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const finished = counted.filter((s) => s.finished);
  const last = finished[finished.length - 1];
  if (!last) return null;
  const next = counted.find((s) => s.startsOn > last.startsOn);
  if (next && parisDay(now) >= mondayOf(next.startsOn)) return null;
  return last.id;
}

/**
 * Pictos de tous les joueurs de la saison. Les ×2 joués sur des courses pas encore parties
 * restent invisibles pour les autres joueurs (pronostics cachés, migration 0018) ; les Pépites
 * ne sont lisibles qu'une fois révélées, ce qui est justement ce qu'on affiche.
 */
/** Pictos communs à tous les joueurs (tout sauf les ×2), sous forme sérialisable pour le cache. */
export type SharedBadges = [string, PlayerBadges][];

export async function computeSharedBadges(supabase: SupabaseClient, seasonId: string): Promise<SharedBadges> {
  // Lecture paginée : Supabase plafonne une requête à 1000 lignes, et la saison en compte bien
  // plus (une par joueur et par course). Sans ça, victoires et dossards rouges étaient calculés
  // sur une partie des points seulement (dossard rouge au mauvais joueur, 29/11/2026).
  const [ledger, bonusLedger, { data: pepites }, { data: races }] = await Promise.all([
    fetchAll<any>((from, to) =>
      supabase
        .from("score_ledger")
        .select("id, user_id, race_id, points, perfect:breakdown->pronoParfaitBonus")
        .eq("season_id", seasonId)
        // Étapes hors classement (×0) : ni victoire, ni dossard rouge, ni prono parfait comptés.
        .eq("counts_in_standings", true)
        .not("race_id", "is", null)
        .order("id")
        .range(from, to)
    ),
    // Questions bonus : leurs points comptent dans le classement de l'étape, donc pour son dossard rouge.
    fetchAll<any>((from, to) =>
      supabase
        .from("score_ledger")
        .select("id, user_id, points, bonus_questions!inner(race_id)")
        .eq("season_id", seasonId)
        .eq("counts_in_standings", true)
        .order("id")
        .range(from, to)
    ).catch(() => [] as any[]),
    supabase.from("pepites").select("user_id, sex").eq("season_id", seasonId).eq("bonus_claimed", true),
    supabase.from("races").select("id, stage_id, status, stages!inner(season_id)").eq("stages.season_id", seasonId),
  ]);

  const badges = new Map<string, PlayerBadges>();
  const get = (userId: string) => {
    let entry = badges.get(userId);
    if (!entry) badges.set(userId, (entry = { ...NO_BADGES }));
    return entry;
  };
  const ledgerRows = (ledger as any[]).map((l) => ({ userId: l.user_id, raceId: l.race_id, points: Number(l.points) }));
  const wins = countRaceWins(ledgerRows);
  for (const [userId, count] of Array.from(wins)) get(userId).raceWins = count;
  const bonusRows = (bonusLedger as any[])
    .filter((l) => l.bonus_questions?.race_id)
    .map((l) => ({ userId: l.user_id, raceId: l.bonus_questions.race_id as string, points: Number(l.points) }));
  const winners = stageWinners(
    [...ledgerRows, ...bonusRows],
    ((races ?? []) as any[]).map((r) => ({ id: r.id, stageId: r.stage_id, finished: r.status === "finished" }))
  );
  for (const [stageId, userIds] of Array.from(winners)) {
    for (const userId of Array.from(userIds)) {
      const b = get(userId);
      b.wonStageIds = [...(b.wonStageIds ?? []), stageId];
      b.stageWins = b.wonStageIds.length;
    }
  }
  for (const l of ledger as any[]) if (Number(l.perfect ?? 0) > 0) get(l.user_id).perfectPicks += 1;
  for (const p of (pepites ?? []) as any[]) {
    const b = get(p.user_id);
    b.pepites += 1;
    if (p.sex === "F" || p.sex === "H") b.pepiteSexes = Array.from(new Set([...(b.pepiteSexes ?? []), p.sex])).sort() as ("F" | "H")[];
  }
  return Array.from(badges);
}

/**
 * Partie pure (testée) : la victoire sur l'étape « fraîche » passe à côté du pseudo, les autres
 * restent comptées sur la 2e ligne.
 */
export function splitStageWins(b: PlayerBadges, freshStageId: string | null): PlayerBadges {
  const won = b.wonStageIds ?? [];
  const fresh = freshStageId != null && won.includes(freshStageId);
  return { ...b, freshStageWin: fresh, stageWins: won.length - (fresh ? 1 : 0) };
}

/**
 * Pictos de tous les joueurs : partie commune en cache (src/lib/publicCache.ts), plus les ×2 lus avec
 * la session du joueur (ses propres ×2 sur des courses pas encore parties ne sont visibles que de lui).
 */
export async function getPlayerBadges(supabase: SupabaseClient, seasonId: string, now: Date): Promise<Map<string, PlayerBadges>> {
  const [shared, { data: x2 }, { data: stages }] = await Promise.all([
    getCachedSharedBadges(seasonId),
    supabase
      .from("predictions")
      .select("user_id, races!inner(stages!inner(season_id))")
      .eq("bonus_x2_used", true)
      .eq("races.stages.season_id", seasonId),
    // Date à part du cache : le dossard rouge de la dernière étape passe en 2e ligne le lundi de la semaine suivante.
    supabase.from("stages").select("id, starts_on, counts_in_standings, races(status)").eq("season_id", seasonId),
  ]);
  const freshStageId = pickFreshStageId(
    ((stages ?? []) as any[]).map((s) => ({
      id: s.id,
      startsOn: s.starts_on,
      countsInStandings: s.counts_in_standings !== false,
      finished: (s.races ?? []).length > 0 && (s.races as any[]).every((r) => r.status === "finished"),
    })),
    now
  );
  const badges = new Map<string, PlayerBadges>(shared.map(([userId, b]) => [userId, splitStageWins(b, freshStageId)]));
  for (const p of (x2 ?? []) as any[]) {
    let entry = badges.get(p.user_id);
    if (!entry) badges.set(p.user_id, (entry = { ...NO_BADGES }));
    entry.x2Used += 1;
  }
  return badges;
}
