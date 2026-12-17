import { compareStandings, type StandingRow } from "./scoring/tiebreak";

export interface LedgerEntry {
  user_id: string;
  source: string;
  draw: string | null;
  points: number;
  detail: Record<string, any> | null;
}

export interface Standing extends StandingRow {
  rank: number;
}

/**
 * Classement d'un tournoi à partir du grand livre : total des points, puis départage du
 * règlement (bons vainqueurs, bonus outsider, vainqueur messieurs puis dames trouvé).
 */
export function buildStandings(rows: LedgerEntry[]): Standing[] {
  const byUser = new Map<string, StandingRow>();
  for (const r of rows) {
    const s =
      byUser.get(r.user_id) ??
      ({ userId: r.user_id, points: 0, correctPicks: 0, outsiderBonuses: 0, foundMenWinner: false, foundWomenWinner: false } as StandingRow);
    s.points += r.points;
    if (r.source === "match" && r.detail?.won) s.correctPicks += 1;
    if (r.source === "match" && (r.detail?.outsider ?? 0) > 0) s.outsiderBonuses += 1;
    if (r.source === "winner" && r.points > 0) {
      if (r.draw === "M") s.foundMenWinner = true;
      if (r.draw === "W") s.foundWomenWinner = true;
    }
    byUser.set(r.user_id, s);
  }
  const sorted = [...byUser.values()].sort((a, b) => compareStandings(a, b) || a.userId.localeCompare(b.userId));
  const result: Standing[] = [];
  sorted.forEach((s, i) => {
    const prev = result[i - 1];
    const tied = prev && compareStandings(prev, s) === 0;
    result.push({ ...s, rank: tied ? prev.rank : i + 1 });
  });
  return result;
}
