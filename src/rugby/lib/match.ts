import { RUGBY_CONFIG, type Outcome } from "../../teamsport/lib/scoring";

/** Réglage du moteur commun pour le rugby (tranches 1–7, 8–14, 15–21, 22+ et le nul). */
export const CONFIG = RUGBY_CONFIG;

export interface Team {
  id: string;
  name: string;
  country_code: string | null;
  short_name: string | null;
  color: string | null;
}

export const TEAM_COLUMNS = "id, name, country_code, short_name, color";

export interface Match {
  id: string;
  competition_id: string;
  round: number;
  round_label: string | null;
  home_team_id: string;
  away_team_id: string;
  kickoff_at: string;
  venue: string | null;
  perfect_score: boolean;
  home_score: number | null;
  away_score: number | null;
  odds: Partial<Record<Outcome, number>>;
}

export const MATCH_COLUMNS =
  "id, competition_id, round, round_label, home_team_id, away_team_id, kickoff_at, venue, perfect_score, home_score, away_score, odds";

export interface Competition {
  id: string;
  name: string;
  season: number;
  is_visible: boolean;
  winner_team_id: string | null;
}

export const COMPETITION_COLUMNS = "id, name, season, is_visible, winner_team_id";

export function isMatchLocked(match: Pick<Match, "kickoff_at">, now: Date): boolean {
  return new Date(match.kickoff_at).getTime() <= now.getTime();
}

/** Prono du tournoi fermé au premier coup d'envoi (ouvert tant qu'aucun match n'est programmé). */
export function competitionLockAt(matches: Pick<Match, "kickoff_at">[]): string | null {
  if (matches.length === 0) return null;
  return matches.map((m) => m.kickoff_at).reduce((a, b) => (new Date(a) < new Date(b) ? a : b));
}

export function isCompetitionLocked(matches: Pick<Match, "kickoff_at">[], now: Date): boolean {
  const at = competitionLockAt(matches);
  return !!at && new Date(at).getTime() <= now.getTime();
}

export function hasScore(m: Pick<Match, "home_score" | "away_score">): boolean {
  return m.home_score != null && m.away_score != null;
}

/**
 * Drapeau d'une équipe : code ISO à 2 lettres (FR → 🇫🇷), ou nation britannique (GB-ENG, GB-SCT,
 * GB-WLS) en drapeau à balises Unicode.
 */
export function flagFor(code: string | null | undefined): string {
  if (!code) return "🏉";
  const sub = code.toUpperCase().match(/^GB-(ENG|SCT|WLS)$/);
  if (sub) {
    const tag = ("gb" + sub[1].toLowerCase()).split("").map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0)));
    return "🏴" + tag.join("") + String.fromCodePoint(0xe007f);
  }
  if (!/^[A-Za-z]{2}$/.test(code)) return "🏉";
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function playerName(p: { first_name: string; last_name: string } | null | undefined): string {
  return p ? `${p.first_name} ${p.last_name}` : "?";
}
