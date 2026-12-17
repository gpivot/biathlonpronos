/**
 * TennisPronos — règles du jeu Roland-Garros (docs/tennis/reglement-roland-garros.md, 17/12/2026).
 * Fonctions pures, sans accès à la base : tout le calcul des points se fait ici.
 */

/** Tableaux de simple : messieurs (M, 3 sets gagnants) et dames (W, 2 sets gagnants). */
export type Draw = "M" | "W";

/** Tours d'un tableau à 128 : 1 = 1er tour … 7 = finale. */
export type Round = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const ROUNDS: Round[] = [1, 2, 3, 4, 5, 6, 7];
export const FINAL_ROUND: Round = 7;

export const ROUND_LABELS: Record<Round, string> = {
  1: "1er tour",
  2: "2e tour",
  3: "3e tour",
  4: "8es de finale",
  5: "Quarts de finale",
  6: "Demi-finales",
  7: "Finale",
};

/** Sets à gagner pour remporter un match. */
export function setsToWin(draw: Draw): number {
  return draw === "M" ? 3 : 2;
}

/** Catégories fixées par les têtes de série : A (1-8), B (9-32), C (non têtes de série). */
export type Category = "A" | "B" | "C";

export function categoryOf(seed: number | null | undefined): Category {
  if (seed != null && seed >= 1 && seed <= 8) return "A";
  if (seed != null && seed >= 9 && seed <= 32) return "B";
  return "C";
}

const CATEGORY_RANK: Record<Category, number> = { A: 0, B: 1, C: 2 };

/** Écart de catégorie en faveur du joueur choisi (> 0 : il était l'outsider). */
export function outsiderGap(picked: Category, opponent: Category): number {
  return Math.max(0, CATEGORY_RANK[picked] - CATEGORY_RANK[opponent]);
}

/** Coefficient du tour : ×1 (tours 1-3), ×2 (8es, quarts), ×3 (demies, finale). */
export function roundCoefficient(round: Round): number {
  if (round <= 3) return 1;
  if (round <= 5) return 2;
  return 3;
}

export const POINTS_PER_SET = 10;
export const WIN_BONUS = 10;
/** Bonus outsider selon l'écart de catégorie (1 ou 2). */
export const OUTSIDER_BONUS: Record<number, number> = { 0: 0, 1: 30, 2: 60 };
