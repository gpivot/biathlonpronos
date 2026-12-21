import { scoreCompetitionPick, scoreMatchPick, winsByTeam, type MatchPick, type Outcome } from "../../teamsport/lib/scoring";
import { CONFIG, type Match } from "./match";

export interface MatchPlayerRow {
  player_id: string;
  odds: number;
  points_scored: number | null;
}

export interface PredictionRow extends MatchPick {
  user_id: string;
}

export interface LedgerRow {
  user_id: string;
  kind: "match" | "competition";
  match_id: string | null;
  points: number;
  detail: Record<string, unknown>;
}

/** Lignes « match » du grand livre : une par prono, une fois le score connu. */
export function buildMatchLedger(match: Match, players: MatchPlayerRow[], predictions: PredictionRow[]): LedgerRow[] {
  const byPlayer = new Map(players.map((p) => [p.player_id, { odds: p.odds, performance: p.points_scored }]));
  const rows: LedgerRow[] = [];
  for (const p of predictions) {
    const s = scoreMatchPick(match, { outcome: p.outcome as Outcome, player_id: p.player_id, winner_score: p.winner_score }, byPlayer, CONFIG);
    if (s) rows.push({ user_id: p.user_id, kind: "match", match_id: match.id, points: s.points, detail: s.detail });
  }
  return rows;
}

/**
 * Lignes « competition » : vainqueur du tournoi et équipe favorite. Une ligne seulement quand elle
 * rapporte quelque chose, pour ne pas faire entrer au classement un joueur sans point.
 */
export function buildCompetitionLedger(
  matches: Pick<Match, "home_team_id" | "away_team_id" | "home_score" | "away_score">[],
  teamOdds: Map<string, number>,
  winnerTeamId: string | null,
  picks: { user_id: string; winner_team_id: string | null; favorite_team_id: string | null }[]
): LedgerRow[] {
  const wins = winsByTeam(matches);
  const rows: LedgerRow[] = [];
  for (const p of picks) {
    const s = scoreCompetitionPick(p, teamOdds, winnerTeamId, p.favorite_team_id ? (wins.get(p.favorite_team_id) ?? 0) : 0);
    if (s.points !== 0) rows.push({ user_id: p.user_id, kind: "competition", match_id: null, points: s.points, detail: s.detail });
  }
  return rows;
}

export interface RugbyLedgerEntry {
  user_id: string;
  match_id: string | null;
  kind: string;
  points: number;
}

export interface RugbyStanding {
  userId: string;
  rank: number;
  points: number;
  /** Matchs notés. */
  matches: number;
  /** Meilleur match (départage). */
  best: number;
}

/** Classement d'une compétition : total, puis meilleur match, puis matchs joués (départage à confirmer). */
export function buildRugbyStandings(rows: RugbyLedgerEntry[]): RugbyStanding[] {
  const byUser = new Map<string, { points: number; matches: number; best: number }>();
  for (const r of rows) {
    const s = byUser.get(r.user_id) ?? { points: 0, matches: 0, best: 0 };
    s.points += r.points;
    if (r.kind === "match") {
      s.matches += 1;
      s.best = Math.max(s.best, r.points);
    }
    byUser.set(r.user_id, s);
  }
  const list = [...byUser.entries()].map(([userId, s]) => ({ userId, ...s }));
  const cmp = (a: (typeof list)[number], b: (typeof list)[number]) => b.points - a.points || b.best - a.best || b.matches - a.matches;
  list.sort((a, b) => cmp(a, b) || a.userId.localeCompare(b.userId));
  const out: RugbyStanding[] = [];
  list.forEach((s, i) => {
    const prev = out[i - 1];
    out.push({ ...s, rank: prev && cmp(prev, s) === 0 ? prev.rank : i + 1 });
  });
  return out;
}
