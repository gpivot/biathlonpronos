import { describe, expect, it } from "vitest";
import { buildCompetitionLedger, buildMatchLedger, buildRugbyStandings } from "../ledger";
import type { Match } from "../match";

const match: Match = {
  id: "m1",
  competition_id: "c1",
  round: 1,
  round_label: null,
  home_team_id: "FRA",
  away_team_id: "IRL",
  kickoff_at: "2027-02-05T20:10:00Z",
  venue: null,
  perfect_score: true,
  home_score: 27,
  away_score: 24,
  odds: { H1: 4, H2: 7, A1: 5 },
};

describe("grand livre rugby", () => {
  it("une ligne par prono, rien sans score", () => {
    const players = [
      { player_id: "ramos", odds: 2, points_scored: 12 },
      { player_id: "penaud", odds: 8, points_scored: 0 },
    ];
    const preds = [
      { user_id: "g", outcome: "H1" as const, player_id: "ramos", winner_score: 25 },
      { user_id: "l", outcome: "H2" as const, player_id: "penaud", winner_score: null },
      { user_id: "m", outcome: "A1" as const, player_id: null, winner_score: 27 },
    ];
    const rows = buildMatchLedger(match, players, preds);
    expect(rows.map((r) => [r.user_id, r.points])).toEqual([
      ["g", 40 + 24 + 180],
      ["l", 35],
      ["m", 0],
    ]);
    expect(buildMatchLedger({ ...match, home_score: null }, players, preds)).toEqual([]);
  });

  it("prono du tournoi : lignes non nulles seulement", () => {
    const odds = new Map([
      ["FRA", 2],
      ["IRL", 3],
      ["ITA", 40],
    ]);
    const rows = buildCompetitionLedger([match], odds, null, [
      { user_id: "g", winner_team_id: "IRL", favorite_team_id: "FRA" },
      { user_id: "l", winner_team_id: "FRA", favorite_team_id: "ITA" },
    ]);
    expect(rows).toEqual([{ user_id: "g", kind: "competition", match_id: null, points: 20, detail: { winnerPoints: 0, favoriteWins: 1, favoritePoints: 20 } }]);
  });

  it("classement : total, puis meilleur match", () => {
    const s = buildRugbyStandings([
      { user_id: "a", match_id: "m1", kind: "match", points: 100 },
      { user_id: "a", match_id: "m2", kind: "match", points: 50 },
      { user_id: "b", match_id: "m1", kind: "match", points: 120 },
      { user_id: "b", match_id: null, kind: "competition", points: 30 },
      { user_id: "c", match_id: "m1", kind: "match", points: 20 },
    ]);
    expect(s.map((x) => [x.userId, x.rank, x.points, x.matches])).toEqual([
      ["b", 1, 150, 1],
      ["a", 2, 150, 2],
      ["c", 3, 20, 1],
    ]);
  });
});
