/**
 * Moteur de points commun aux sports d'équipe (rugby d'abord, basket ensuite), choix de Guillaume
 * du 21/12/2026 (docs/rugby/reglement.md) :
 * - prono d'écart : 4 tranches par vainqueur (serrée … très large) et le nul, chaque issue cotée ;
 * - joueur du match : cote × sa performance (points marqués au rugby, évaluation au basket) ;
 * - score parfait : total de l'équipe gagnante deviné, 200 − 10 par point d'écart ;
 * - prono du tournoi : vainqueur et équipe favorite.
 * Les points marqués « à confirmer » sont consignés dans docs/rugby/architecture.md.
 */

/** Issue d'un match : victoire à domicile (H1 serrée … H4 très large), nul, victoire à l'extérieur. */
export type Outcome = "H1" | "H2" | "H3" | "H4" | "D" | "A1" | "A2" | "A3" | "A4";
export const OUTCOMES: Outcome[] = ["H1", "H2", "H3", "H4", "D", "A1", "A2", "A3", "A4"];

export interface TeamSportConfig {
  /** Écart maximal des 3 premières tranches (la 4e : au-delà). Rugby : 7, 14, 21. */
  bands: [number, number, number];
  /** Le nul existe-t-il (rugby oui, basket non) ? */
  draw: boolean;
}

export const RUGBY_CONFIG: TeamSportConfig = { bands: [7, 14, 21], draw: true };
/** Basket (pas encore branché) : 1–5, 6–10, 11–15, 16+, pas de nul. */
export const BASKET_CONFIG: TeamSportConfig = { bands: [5, 10, 15], draw: false };

/** Bon prono d'écart : cote × 10. */
export const OUTCOME_MULTIPLIER = 10;
/** Bon vainqueur, tranche voisine : moitié des points de l'issue choisie (à confirmer). */
export const NEIGHBOUR_SHARE = 0.5;
export const PERFECT_SCORE_MAX = 200;
export const PERFECT_SCORE_STEP = 10;
/** Vainqueur du tournoi : cote de l'équipe × 20 (à confirmer). */
export const WINNER_MULTIPLIER = 20;
/** Équipe favorite : cote × 10 à chacune de ses victoires (à confirmer). */
export const FAVORITE_WIN_MULTIPLIER = 10;
export const OUTCOME_ODDS_MIN = 1;
export const OUTCOME_ODDS_MAX = 50;

export function outcomesFor(config: TeamSportConfig): Outcome[] {
  return config.draw ? OUTCOMES : OUTCOMES.filter((o) => o !== "D");
}

/** Tranche d'écart (1 à 4) d'une victoire. */
export function bandOf(margin: number, config: TeamSportConfig): 1 | 2 | 3 | 4 {
  const m = Math.abs(margin);
  if (m <= config.bands[0]) return 1;
  if (m <= config.bands[1]) return 2;
  if (m <= config.bands[2]) return 3;
  return 4;
}

/** Issue réelle d'un match d'après le score. */
export function outcomeOf(homeScore: number, awayScore: number, config: TeamSportConfig): Outcome {
  if (homeScore === awayScore) return "D";
  const band = bandOf(homeScore - awayScore, config);
  return `${homeScore > awayScore ? "H" : "A"}${band}` as Outcome;
}

/** Côté gagnant d'une issue : H, A ou D. */
export function sideOf(outcome: Outcome): "H" | "A" | "D" {
  return outcome[0] as "H" | "A" | "D";
}

/** Libellé d'une tranche : « 1 à 7 », « 22 et + ». */
export function bandRange(band: number, config: TeamSportConfig): { min: number; max: number | null } {
  const bounds = [0, ...config.bands];
  return { min: bounds[band - 1] + 1, max: band <= 3 ? bounds[band] : null };
}

/**
 * Points du prono d'écart : cote × 10 pour la bonne issue, la moitié (arrondie) pour le bon
 * vainqueur dans une tranche voisine, 0 sinon.
 */
export function outcomePoints(pick: Outcome, actual: Outcome, odds: Partial<Record<Outcome, number>>): { points: number; hit: "exact" | "near" | null } {
  const value = (odds[pick] ?? 0) * OUTCOME_MULTIPLIER;
  if (pick === actual) return { points: value, hit: "exact" };
  if (sideOf(pick) !== "D" && sideOf(pick) === sideOf(actual) && Math.abs(Number(pick[1]) - Number(actual[1])) === 1) {
    return { points: Math.round(value * NEIGHBOUR_SHARE), hit: "near" };
  }
  return { points: 0, hit: null };
}

/** Joueur du match : cote × performance (points marqués), jamais négatif. */
export function playerPoints(odds: number, performance: number | null | undefined): number {
  return performance && performance > 0 ? odds * performance : 0;
}

/**
 * Score parfait : 200 − 10 par point d'écart sur le total de l'équipe gagnante (sur un nul, le
 * score de l'une ou l'autre), jamais négatif, seulement si le vainqueur est le bon (à confirmer).
 */
export function perfectScorePoints(pick: Outcome, guess: number | null | undefined, homeScore: number, awayScore: number): number {
  if (guess == null) return 0;
  const actual = homeScore === awayScore ? "D" : homeScore > awayScore ? "H" : "A";
  if (sideOf(pick) !== actual) return 0;
  const winnerScore = Math.max(homeScore, awayScore);
  return Math.max(0, PERFECT_SCORE_MAX - PERFECT_SCORE_STEP * Math.abs(guess - winnerScore));
}

export interface MatchForScoring {
  home_score: number | null;
  away_score: number | null;
  perfect_score: boolean;
  odds: Partial<Record<Outcome, number>>;
}

export interface MatchPick {
  outcome: Outcome;
  player_id: string | null;
  winner_score: number | null;
}

export interface MatchPickScore {
  points: number;
  detail: {
    actual: Outcome;
    outcome: Outcome;
    hit: "exact" | "near" | null;
    outcomePoints: number;
    player: string | null;
    playerPoints: number;
    perfectPoints: number;
  };
}

/** Points d'un prono de match une fois le score connu (null tant qu'il ne l'est pas). */
export function scoreMatchPick(
  match: MatchForScoring,
  pick: MatchPick,
  players: Map<string, { odds: number; performance: number | null }>,
  config: TeamSportConfig
): MatchPickScore | null {
  if (match.home_score == null || match.away_score == null) return null;
  const actual = outcomeOf(match.home_score, match.away_score, config);
  const o = outcomePoints(pick.outcome, actual, match.odds);
  const p = pick.player_id ? players.get(pick.player_id) : undefined;
  const pp = p ? playerPoints(p.odds, p.performance) : 0;
  const perfect = match.perfect_score ? perfectScorePoints(pick.outcome, pick.winner_score, match.home_score, match.away_score) : 0;
  return {
    points: o.points + pp + perfect,
    detail: { actual, outcome: pick.outcome, hit: o.hit, outcomePoints: o.points, player: pick.player_id, playerPoints: pp, perfectPoints: perfect },
  };
}

/**
 * Prono du tournoi : vainqueur (cote × 20, une fois le vainqueur saisi) et équipe favorite (cote ×
 * 10 à chacune de ses victoires, au fil des matchs).
 */
export function scoreCompetitionPick(
  pick: { winner_team_id: string | null; favorite_team_id: string | null },
  teamOdds: Map<string, number>,
  winnerTeamId: string | null,
  favoriteWins: number
): { points: number; detail: { winnerPoints: number; favoriteWins: number; favoritePoints: number } } {
  const winnerPoints = winnerTeamId && pick.winner_team_id === winnerTeamId ? (teamOdds.get(winnerTeamId) ?? 0) * WINNER_MULTIPLIER : 0;
  const favoritePoints = pick.favorite_team_id ? (teamOdds.get(pick.favorite_team_id) ?? 0) * FAVORITE_WIN_MULTIPLIER * favoriteWins : 0;
  return { points: winnerPoints + favoritePoints, detail: { winnerPoints, favoriteWins, favoritePoints } };
}

/** Victoires de chaque équipe dans les matchs joués. */
export function winsByTeam(matches: { home_team_id: string; away_team_id: string; home_score: number | null; away_score: number | null }[]): Map<string, number> {
  const wins = new Map<string, number>();
  for (const m of matches) {
    if (m.home_score == null || m.away_score == null || m.home_score === m.away_score) continue;
    const w = m.home_score > m.away_score ? m.home_team_id : m.away_team_id;
    wins.set(w, (wins.get(w) ?? 0) + 1);
  }
  return wins;
}

/** Points défi (épreuves multi-sports) : le premier marque 100, les autres au prorata. */
export function challengePoints(points: number, winnerPoints: number): number {
  if (winnerPoints <= 0) return 0;
  return Math.max(0, Math.round((100 * points) / winnerPoints));
}

/** Nettoie les cotes saisies : seulement les issues connues, entiers de 1 à 50. */
export function sanitizeOdds(raw: unknown): Partial<Record<Outcome, number>> {
  const out: Partial<Record<Outcome, number>> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const o of OUTCOMES) {
    const v = (raw as Record<string, unknown>)[o];
    if (typeof v === "number" && Number.isInteger(v) && v >= OUTCOME_ODDS_MIN && v <= OUTCOME_ODDS_MAX) out[o] = v;
  }
  return out;
}
