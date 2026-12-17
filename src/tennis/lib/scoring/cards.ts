import { FINAL_ROUND, type Round } from "./rules";

/** Cartes gagnées à la fin d'un tour, selon le classement sur ce tour seulement. */
export type BonusCard = "triple" | "double" | "assurance" | "sabotage";
export const CARD_BY_QUARTER: BonusCard[] = ["triple", "double", "assurance", "sabotage"];

/**
 * Attribue les cartes d'un tour : classement aux points sur le tour (pronos match par match, les
 * deux tableaux réunis), découpé en quatre quarts. Premier quart : Triple, deuxième : Double,
 * troisième : Assurance, dernier : Sabotage.
 *
 * « À confirmer » : à égalité de points, les joueurs reçoivent la même carte, la meilleure des
 * quarts qu'ils occupent (on ne coupe pas un groupe d'ex aequo). Les quarts sont calculés sur le
 * nombre de joueurs ayant déposé au moins un prono sur le tour. Pas de carte au tour de la finale.
 */
export function cardsForRound(round: Round, roundPoints: Map<string, number>): Map<string, BonusCard> {
  const cards = new Map<string, BonusCard>();
  if (round >= FINAL_ROUND) return cards;
  const ranked = [...roundPoints.entries()].sort((a, b) => b[1] - a[1]);
  const n = ranked.length;
  if (n === 0) return cards;
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && ranked[j + 1][1] === ranked[i][1]) j++;
    // Quart de la première place du groupe d'ex aequo.
    const quarter = Math.min(3, Math.floor((i * 4) / n));
    for (let k = i; k <= j; k++) cards.set(ranked[k][0], CARD_BY_QUARTER[quarter]);
    i = j + 1;
  }
  return cards;
}

/** Une carte gagnée au tour N se joue au tour N + 1 uniquement. */
export function cardPlayableRound(earnedAt: Round): Round | null {
  return earnedAt >= FINAL_ROUND ? null : ((earnedAt + 1) as Round);
}
