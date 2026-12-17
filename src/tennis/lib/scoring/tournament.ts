import { categoryOf, FINAL_ROUND, type Round } from "./rules";

/**
 * Parcours d'un joueur dans un tableau : tour où il a été éliminé (1 à 7), ou 8 s'il a gagné le
 * tournoi. Un joueur encore en lice a `eliminatedAt` null.
 */
export type Progress = { eliminatedAt: Round | null; champion: boolean };

/** Multiplicateur des « 3 joueurs à cotes » selon le tour atteint. */
export const ODDS_MULTIPLIER: Record<Round | 8, number> = { 1: 2, 2: 4, 3: 8, 4: 14, 5: 20, 6: 26, 7: 36, 8: 50 };

/** Étape atteinte : tour d'élimination, ou 8 pour le vainqueur. Null tant que le joueur joue. */
export function finalStage(progress: Progress): Round | 8 | null {
  if (progress.champion) return 8;
  return progress.eliminatedAt;
}

/** Points d'un des 3 joueurs à cotes : cote × multiplicateur du tour atteint (0 tant qu'il joue). */
export function oddsPlayerPoints(odds: number, progress: Progress): number {
  const stage = finalStage(progress);
  return stage == null ? 0 : odds * ODDS_MULTIPLIER[stage];
}

/** Grille de cotes indicative selon la tête de série (l'organisateur peut l'ajuster). */
export function defaultOdds(seed: number | null | undefined): number {
  if (seed == null || seed < 1 || seed > 32) return 45;
  if (seed <= 2) return 10;
  if (seed <= 4) return 15;
  if (seed <= 8) return 20;
  if (seed <= 16) return 25;
  return 30;
}

/** Cote d'un lucky loser. */
export const LUCKY_LOSER_ODDS = 50;

/** Vainqueur du tournoi : 400 pts, +200 s'il n'était pas l'une des 4 premières têtes de série. */
export function winnerPickPoints(pickedId: string, championId: string | null, championSeed: number | null): number {
  if (!championId || pickedId !== championId) return 0;
  return 400 + (championSeed != null && championSeed >= 1 && championSeed <= 4 ? 0 : 200);
}

/** Pépite cachée (non tête de série) : 100 pts par tour passé (match gagné, forfait compris). */
export function pepitePoints(roundsPassed: number): number {
  return Math.max(0, roundsPassed) * 100;
}

/**
 * La pépite est révélée à son élimination ou dès qu'elle atteint les 8es (tour 4), c'est-à-dire
 * après avoir passé 3 tours.
 */
export function pepiteRevealed(progress: Progress, roundsPassed: number): boolean {
  return progress.eliminatedAt != null || progress.champion || roundsPassed >= 3;
}

export function isPepiteEligible(seed: number | null | undefined): boolean {
  return categoryOf(seed) === "C";
}

/** Géant aux pieds d'argile : tête de série du top 8 éliminée la première, 200 pts. */
export function isGeantEligible(seed: number | null | undefined): boolean {
  return categoryOf(seed) === "A";
}

export function geantPoints(pickedId: string, firstTop8OutId: string | null): number {
  return firstTop8OutId != null && pickedId === firstTop8OutId ? 200 : 0;
}

/**
 * Première tête de série du top 8 éliminée : celle dont le match perdu s'est terminé le plus tôt.
 * « À confirmer » : deux matches finis au même moment sont départagés par le tour, puis par l'ordre
 * de saisie (rang dans la liste).
 */
export function firstTop8Eliminated(
  losses: { playerId: string; seed: number | null; round: Round; finishedAt: string }[]
): string | null {
  const top8 = losses.filter((l) => isGeantEligible(l.seed));
  if (top8.length === 0) return null;
  const sorted = top8
    .map((l, index) => ({ ...l, index }))
    .sort((a, b) => a.finishedAt.localeCompare(b.finishedAt) || a.round - b.round || a.index - b.index);
  return sorted[0].playerId;
}

/**
 * Nation favorite : 10 pts par match gagné par un joueur ou une joueuse de cette nation, à partir
 * du 2e tour (les deux tableaux). « À confirmer » : une victoire par forfait ne compte pas (le
 * match est annulé), un abandon de l'adversaire compte.
 */
export function nationPoints(
  nation: string,
  wins: { nation: string; round: Round; outcome: "completed" | "retired" | "walkover" }[]
): number {
  return wins.filter((w) => w.nation === nation && w.round >= 2 && w.outcome !== "walkover").length * 10;
}

export { FINAL_ROUND };
