import {
  COMBO_BONUS,
  GRID_ODDS_STEP,
  ODDS_CAP,
  PERFECT_BONUS,
  PIT_LANE,
  POLE_Q1_MALUS,
  POLE_Q2_MALUS,
  POLE_SCALE,
  Q2_LAST,
  Q3_SIZE,
  RACE_SCALE,
  SPRINT_SCALE,
  type RaceStatus,
} from "./rules";

/**
 * Cote sur la grille : cote de base + 1 par place de recul (le poleman garde sa cote de base),
 * plafonnée à 50 sans jamais descendre sous la cote de base. Départ des stands (place 99) : compté
 * comme dernier de la grille. Sans grille connue : cote de base.
 */
export function gridOdds(baseOdds: number, gridPos: number | null | undefined, gridSize: number): number {
  if (gridPos == null) return baseOdds;
  const pos = gridPos >= PIT_LANE ? Math.max(gridSize, 1) : gridPos;
  const odds = baseOdds + (pos - 1) * GRID_ODDS_STEP;
  return Math.max(baseOdds, Math.min(odds, ODDS_CAP));
}

/** Place à l'arrivée qui compte : un pilote non classé (abandon, disqualifié, non partant) n'en a pas. */
export function finishingPos(pos: number | null | undefined, status: RaceStatus | null | undefined): number | null {
  if (pos == null) return null;
  if (status && status !== "classified") return null;
  return pos;
}

/** Points d'un pilote à la course : cote × barème du Top 10. */
export function racePoints(odds: number, pos: number | null): number {
  if (pos == null || pos < 1 || pos > RACE_SCALE.length) return 0;
  return odds * RACE_SCALE[pos - 1];
}

/** Points d'un pilote au sprint : cote × barème du relais biathlon (Top 5). */
export function sprintPoints(odds: number, pos: number | null): number {
  if (pos == null || pos < 1 || pos > SPRINT_SCALE.length) return 0;
  return odds * SPRINT_SCALE[pos - 1];
}

/** Points du prono pole : 100 / 60 / 40 / 25 / 15, 0 du 6e au 10e, −20 éliminé en Q2, −50 en Q1. */
export function polePoints(qualiPos: number | null): number {
  // Pilote absent des qualifications (forfait) : choix annulé, 0 point.
  if (qualiPos == null) return 0;
  if (qualiPos <= POLE_SCALE.length) return POLE_SCALE[qualiPos - 1];
  if (qualiPos <= Q3_SIZE) return 0;
  if (qualiPos <= Q2_LAST) return POLE_Q2_MALUS;
  return POLE_Q1_MALUS;
}

export interface RaceDriverResult {
  driverId: string;
  /** Cote sur la grille (déjà réajustée). */
  odds: number;
  /** Place classée à l'arrivée, null si non classé. */
  pos: number | null;
}

export interface RaceScore {
  perDriver: Record<string, number>;
  base: number;
  comboBonus: number;
  perfectBonus: number;
  total: number;
  /** Bonus de combinaison obtenu : top3, top5, top10 ou null. */
  combo: "top3" | "top5" | "top10" | null;
  perfect: boolean;
}

/** Meilleure somme possible de 3 pilotes (prono parfait). */
export function bestTrioPoints(results: RaceDriverResult[]): number {
  return results
    .map((r) => racePoints(r.odds, r.pos))
    .sort((a, b) => b - a)
    .slice(0, 3)
    .reduce((s, p) => s + p, 0);
}

/**
 * Score du prono course d'un joueur (3 pilotes), comme une course individuelle de biathlon :
 * cote × barème, bonus Top 3 / Top 5 / Top 10 si les 3 pilotes y sont, prono parfait (+200) à la
 * place de ce bonus si les 3 pilotes sont ceux qui rapportaient le plus.
 */
export function scoreRacePick(pickedIds: string[], results: RaceDriverResult[]): RaceScore {
  const byId = new Map(results.map((r) => [r.driverId, r]));
  const perDriver: Record<string, number> = {};
  for (const id of pickedIds) {
    const r = byId.get(id);
    perDriver[id] = r ? racePoints(r.odds, r.pos) : 0;
  }
  const base = Object.values(perDriver).reduce((s, p) => s + p, 0);

  const positions = pickedIds.map((id) => byId.get(id)?.pos ?? null);
  const full = pickedIds.length === 3 && positions.every((p) => p != null);
  const worst = full ? Math.max(...(positions as number[])) : Infinity;
  const combo = worst <= 3 ? "top3" : worst <= 5 ? "top5" : worst <= 10 ? "top10" : null;

  const best = bestTrioPoints(results);
  const perfect = full && worst <= 10 && best > 0 && base === best;
  const perfectBonus = perfect ? PERFECT_BONUS : 0;
  const comboBonus = perfect || !combo ? 0 : COMBO_BONUS[combo];

  return { perDriver, base, comboBonus, perfectBonus, total: base + comboBonus + perfectBonus, combo, perfect };
}
