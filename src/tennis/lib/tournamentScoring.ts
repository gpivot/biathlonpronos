import { FINAL_ROUND, type Draw, type Round } from "./scoring/rules";
import { firstTop8Eliminated, geantPoints, nationPoints, oddsPlayerPoints, pepitePoints, winnerPickPoints, type Progress } from "./scoring/tournament";
import type { MatchOutcome } from "./scoring/match";

/**
 * Points des pronos du tournoi (vainqueur, 3 joueurs à cotes, Pépite, Géant, nation favorite),
 * recalculés entièrement à partir des matchs saisis : une ligne de grand livre par joueur, par
 * source et par tableau (nation : les deux tableaux réunis, draw null).
 */

export interface ScoredMatch {
  draw: Draw;
  round: Round;
  player1Id: string | null;
  player2Id: string | null;
  winnerId: string | null;
  outcome: MatchOutcome | null;
  finishedAt: string | null;
}

export interface EntryRow {
  playerId: string;
  draw: Draw;
  seed: number | null;
  odds: number | null;
  nation: string | null;
}

export interface TournamentPick {
  userId: string;
  draw: Draw;
  kind: "winner" | "odds" | "pepite" | "geant";
  slot: number;
  playerId: string;
}

export interface TournamentLedgerRow {
  user_id: string;
  source: "winner" | "odds" | "pepite" | "geant" | "nation";
  draw: Draw | null;
  points: number;
  detail: Record<string, unknown>;
}

/** Parcours de chaque joueur : tours passés (victoires, forfaits compris), tour d'élimination, titre. */
export function playerProgress(matches: ScoredMatch[]): Map<string, Progress & { wins: number }> {
  const progress = new Map<string, Progress & { wins: number }>();
  const get = (id: string) => {
    let p = progress.get(id);
    if (!p) progress.set(id, (p = { eliminatedAt: null, champion: false, wins: 0 }));
    return p;
  };
  for (const m of matches) {
    if (!m.winnerId || !m.player1Id || !m.player2Id) continue;
    const loserId = m.winnerId === m.player1Id ? m.player2Id : m.player1Id;
    get(m.winnerId).wins += 1;
    if (m.round === FINAL_ROUND) get(m.winnerId).champion = true;
    get(loserId).eliminatedAt = m.round;
  }
  return progress;
}

export function scoreTournamentPicks(
  matches: ScoredMatch[],
  entries: EntryRow[],
  picks: TournamentPick[],
  nationPicks: Array<{ userId: string; nation: string }>
): TournamentLedgerRow[] {
  const progress = playerProgress(matches);
  const entryOf = new Map(entries.map((e) => [e.playerId, e]));
  const none = { eliminatedAt: null, champion: false, wins: 0 };
  const rows: TournamentLedgerRow[] = [];

  for (const draw of ["M", "W"] as const) {
    const final = matches.find((m) => m.draw === draw && m.round === FINAL_ROUND && m.winnerId);
    const championId = final?.winnerId ?? null;
    const losses = matches
      .filter((m) => m.draw === draw && m.winnerId && m.player1Id && m.player2Id && m.finishedAt)
      .map((m) => {
        const loser = m.winnerId === m.player1Id ? m.player2Id! : m.player1Id!;
        return { playerId: loser, seed: entryOf.get(loser)?.seed ?? null, round: m.round, finishedAt: m.finishedAt! };
      });
    const geantOut = firstTop8Eliminated(losses);
    const byUser = new Map<string, TournamentPick[]>();
    for (const p of picks.filter((p) => p.draw === draw)) byUser.set(p.userId, [...(byUser.get(p.userId) ?? []), p]);

    for (const [userId, userPicks] of byUser) {
      for (const p of userPicks.filter((x) => x.kind === "winner")) {
        const points = winnerPickPoints(p.playerId, championId, championId ? (entryOf.get(championId)?.seed ?? null) : null);
        if (championId) rows.push({ user_id: userId, source: "winner", draw, points, detail: { player: p.playerId, champion: championId } });
      }
      const oddsPicks = userPicks.filter((x) => x.kind === "odds");
      if (oddsPicks.length > 0) {
        const detail = oddsPicks.map((p) => {
          const pr = progress.get(p.playerId) ?? none;
          const odds = entryOf.get(p.playerId)?.odds ?? 0;
          return { player: p.playerId, odds, points: oddsPlayerPoints(odds, pr) };
        });
        rows.push({ user_id: userId, source: "odds", draw, points: detail.reduce((s, d) => s + d.points, 0), detail: { players: detail } });
      }
      for (const p of userPicks.filter((x) => x.kind === "pepite")) {
        const pr = progress.get(p.playerId) ?? none;
        rows.push({ user_id: userId, source: "pepite", draw, points: pepitePoints(pr.wins), detail: { player: p.playerId, rounds: pr.wins } });
      }
      for (const p of userPicks.filter((x) => x.kind === "geant")) {
        if (geantOut) rows.push({ user_id: userId, source: "geant", draw, points: geantPoints(p.playerId, geantOut), detail: { player: p.playerId, first: geantOut } });
      }
    }
  }

  const wins = matches
    .filter((m) => m.winnerId)
    .map((m) => ({ nation: entryOf.get(m.winnerId!)?.nation ?? "", round: m.round, outcome: m.outcome ?? "completed" }));
  for (const n of nationPicks) {
    rows.push({ user_id: n.userId, source: "nation", draw: null, points: nationPoints(n.nation, wins), detail: { nation: n.nation } });
  }
  return rows;
}
