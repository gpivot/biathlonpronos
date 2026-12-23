/**
 * Règles F1Pronos (docs/f1/reglement.md, demande de Guillaume du 21/12/2026). Moteur pur, sans
 * accès à la base : testé dans `__tests__/f1.test.ts`.
 */

export type PickKind = "race" | "sprint" | "pole";
export type RaceStatus = "classified" | "dnf" | "dsq" | "dns";

/** Course : 3 pilotes, barème du biathlon sur le Top 10 (cote × multiplicateur). */
export const RACE_PICKS = 3;
export const RACE_SCALE = [25, 18, 13, 10, 7, 5, 4, 3, 2, 1] as const;

/** Bonus de combinaison du biathlon : les 3 pilotes dans le Top 3 / Top 5 / Top 10. */
export const COMBO_BONUS = { top3: 100, top5: 50, top10: 20 } as const;
/** Prono parfait : les 3 pilotes qui rapportent le plus (remplace le bonus Top 3/5/10). */
export const PERFECT_BONUS = 200;

/** Sprint : 1 pilote, barème du relais biathlon sur le Top 5. */
export const SPRINT_SCALE = [10, 6, 4, 2, 1] as const;

/**
 * Pole position : 1 pilote, points selon sa place en qualifications (de 0 à 100), malus s'il est
 * éliminé en Q2 ou en Q1. « À confirmer » : le barème des places 2 à 10.
 */
export const POLE_SCALE = [100, 60, 40, 25, 15] as const;
export const POLE_Q2_MALUS = -20;
export const POLE_Q1_MALUS = -50;
/** Format 2026-2027 (22 voitures) : Q3 = places 1 à 10, éliminés en Q2 = 11 à 16, en Q1 = 17 et plus. */
export const Q3_SIZE = 10;
export const Q2_LAST = 16;

/** Cote de course : cote de base + 1 par place de recul sur la grille, plafonnée à 50. */
export const GRID_ODDS_STEP = 1;
export const ODDS_CAP = 50;
/** Place enregistrée pour un départ des stands. */
export const PIT_LANE = 99;
