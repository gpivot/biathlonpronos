import { outsiderGap, POINTS_PER_SET, roundCoefficient, setsToWin, WIN_BONUS, OUTSIDER_BONUS, type Category, type Draw, type Round } from "./rules";

/** Fin du match : joué jusqu'au bout, abandon en cours de match, ou forfait avant le match. */
export type MatchOutcome = "completed" | "retired" | "walkover";

export interface MatchResult {
  draw: Draw;
  round: Round;
  outcome: MatchOutcome;
  /** Joueur 1 et joueur 2 du match, avec leur catégorie. */
  player1: { id: string; category: Category };
  player2: { id: string; category: Category };
  winnerId: string;
  /** Sets gagnés par chacun (super tie-break décisif = un set). */
  sets1: number;
  sets2: number;
}

/** Cartes bonus (voir cards.ts). */
export type CardType = "triple" | "double" | "assurance" | "sabotage";

export interface MatchPick {
  pickedId: string;
  /** Carte jouée par ce joueur sur ce match (Triple, Double ou Assurance). */
  card?: "triple" | "double" | "assurance" | null;
  /** Un adversaire a joué un Sabotage sur ce joueur pour ce match. */
  sabotaged?: boolean;
}

export interface MatchScore {
  /** Points du match, coefficient et cartes compris. */
  points: number;
  sets: number;
  won: boolean;
  outsiderBonus: number;
  /** Match annulé (forfait avant le match) : aucun point, carte rendue. */
  void: boolean;
  /** Le Sabotage subi a effectivement retiré un bonus outsider. */
  sabotageApplied: boolean;
}

/**
 * Sets retenus pour chacun : en cas d'abandon, le vainqueur est crédité des sets nécessaires pour
 * gagner, le perdant garde ceux qu'il avait gagnés.
 */
export function creditedSets(result: MatchResult): { sets1: number; sets2: number } {
  if (result.outcome !== "retired") return { sets1: result.sets1, sets2: result.sets2 };
  const need = setsToWin(result.draw);
  return result.winnerId === result.player1.id
    ? { sets1: need, sets2: result.sets2 }
    : { sets1: result.sets1, sets2: need };
}

/**
 * Points d'un prono de match : 10 par set gagné par le joueur choisi, +10 s'il gagne, + bonus
 * outsider s'il gagne en étant moins bien classé (30 ou 60), le tout × coefficient du tour ×
 * carte (Triple ×3, Double ×2). Assurance : si le joueur choisi perd, on marque quand même le
 * bonus de victoire (× coefficient, « à confirmer »). Sabotage subi : bonus outsider annulé.
 */
export function scoreMatchPick(result: MatchResult, pick: MatchPick): MatchScore {
  const isPlayer1 = pick.pickedId === result.player1.id;
  if (!isPlayer1 && pick.pickedId !== result.player2.id) throw new Error("Joueur choisi absent du match.");
  if (result.outcome === "walkover") {
    return { points: 0, sets: 0, won: false, outsiderBonus: 0, void: true, sabotageApplied: false };
  }
  const { sets1, sets2 } = creditedSets(result);
  const sets = isPlayer1 ? sets1 : sets2;
  const won = result.winnerId === pick.pickedId;
  const picked = isPlayer1 ? result.player1 : result.player2;
  const opponent = isPlayer1 ? result.player2 : result.player1;
  const rawOutsider = won ? OUTSIDER_BONUS[outsiderGap(picked.category, opponent.category)] : 0;
  const sabotageApplied = !!pick.sabotaged && rawOutsider > 0;
  const outsiderBonus = sabotageApplied ? 0 : rawOutsider;

  let base = sets * POINTS_PER_SET + (won ? WIN_BONUS : 0) + outsiderBonus;
  if (!won && pick.card === "assurance") base += WIN_BONUS;
  const cardFactor = pick.card === "triple" ? 3 : pick.card === "double" ? 2 : 1;
  const points = base * roundCoefficient(result.round) * cardFactor;
  return { points, sets, won, outsiderBonus, void: false, sabotageApplied };
}
