import { describe, expect, it } from "vitest";
import {
  BASKET_CONFIG,
  bandOf,
  bandRange,
  challengePoints,
  outcomeOf,
  outcomePoints,
  outcomesFor,
  perfectScorePoints,
  playerPoints,
  RUGBY_CONFIG,
  sanitizeOdds,
  scoreCompetitionPick,
  scoreMatchPick,
  winsByTeam,
} from "../scoring";

describe("tranches d'écart", () => {
  it("rugby : 1–7, 8–14, 15–21, 22+", () => {
    expect(bandOf(1, RUGBY_CONFIG)).toBe(1);
    expect(bandOf(7, RUGBY_CONFIG)).toBe(1);
    expect(bandOf(8, RUGBY_CONFIG)).toBe(2);
    expect(bandOf(-14, RUGBY_CONFIG)).toBe(2);
    expect(bandOf(21, RUGBY_CONFIG)).toBe(3);
    expect(bandOf(22, RUGBY_CONFIG)).toBe(4);
    expect(bandRange(1, RUGBY_CONFIG)).toEqual({ min: 1, max: 7 });
    expect(bandRange(4, RUGBY_CONFIG)).toEqual({ min: 22, max: null });
  });
  it("issue d'après le score", () => {
    expect(outcomeOf(27, 24, RUGBY_CONFIG)).toBe("H1");
    expect(outcomeOf(10, 32, RUGBY_CONFIG)).toBe("A4");
    expect(outcomeOf(18, 18, RUGBY_CONFIG)).toBe("D");
    expect(outcomeOf(30, 15, RUGBY_CONFIG)).toBe("H3");
  });
  it("basket : pas de nul, autres bornes", () => {
    expect(outcomesFor(BASKET_CONFIG)).not.toContain("D");
    expect(outcomeOf(100, 94, BASKET_CONFIG)).toBe("H2");
  });
});

describe("prono d'écart", () => {
  const odds = { H1: 3, H2: 5, H3: 9, H4: 15, D: 40, A1: 6, A2: 12, A3: 25, A4: 45 };
  it("bonne issue : cote × 10", () => {
    expect(outcomePoints("H2", "H2", odds)).toEqual({ points: 50, hit: "exact" });
    expect(outcomePoints("D", "D", odds)).toEqual({ points: 400, hit: "exact" });
  });
  it("bon vainqueur, tranche voisine : moitié de l'issue choisie", () => {
    expect(outcomePoints("H3", "H2", odds)).toEqual({ points: 45, hit: "near" });
    expect(outcomePoints("A1", "A2", odds)).toEqual({ points: 30, hit: "near" });
  });
  it("tranche éloignée, mauvais vainqueur ou nul manqué : 0", () => {
    expect(outcomePoints("H1", "H3", odds).points).toBe(0);
    expect(outcomePoints("A1", "H1", odds).points).toBe(0);
    expect(outcomePoints("D", "H1", odds).points).toBe(0);
    expect(outcomePoints("H1", "D", odds).points).toBe(0);
  });
});

describe("joueur du match et score parfait", () => {
  it("joueur : cote × points marqués", () => {
    expect(playerPoints(4, 15)).toBe(60);
    expect(playerPoints(15, 0)).toBe(0);
    expect(playerPoints(15, null)).toBe(0);
  });
  it("score parfait : 200 − 10 par point d'écart, bon vainqueur seulement", () => {
    expect(perfectScorePoints("H1", 27, 27, 24)).toBe(200);
    expect(perfectScorePoints("H3", 22, 27, 24)).toBe(150);
    expect(perfectScorePoints("H1", 60, 27, 24)).toBe(0);
    expect(perfectScorePoints("A1", 27, 27, 24)).toBe(0);
    expect(perfectScorePoints("D", 20, 20, 20)).toBe(200);
    expect(perfectScorePoints("H1", null, 27, 24)).toBe(0);
  });
});

describe("prono d'un match", () => {
  const match = { home_score: 31, away_score: 24, perfect_score: true, odds: { H1: 4, H2: 6 } };
  const players = new Map([
    ["dupont", { odds: 5, performance: 5 }],
    ["ramos", { odds: 2, performance: 16 }],
  ]);
  it("additionne écart, joueur et score parfait", () => {
    const s = scoreMatchPick(match, { outcome: "H1", player_id: "ramos", winner_score: 29 }, players, RUGBY_CONFIG)!;
    expect(s.points).toBe(40 + 32 + 180);
    expect(s.detail).toMatchObject({ actual: "H1", hit: "exact", outcomePoints: 40, playerPoints: 32, perfectPoints: 180 });
  });
  it("pas de score parfait sur un match ordinaire", () => {
    const s = scoreMatchPick({ ...match, perfect_score: false }, { outcome: "H2", player_id: "dupont", winner_score: 31 }, players, RUGBY_CONFIG)!;
    expect(s.points).toBe(30 + 25);
  });
  it("score inconnu : rien", () => {
    expect(scoreMatchPick({ ...match, home_score: null }, { outcome: "H1", player_id: null, winner_score: null }, players, RUGBY_CONFIG)).toBeNull();
  });
});

describe("prono du tournoi", () => {
  const odds = new Map([
    ["FRA", 2],
    ["ITA", 40],
  ]);
  it("vainqueur cote × 20, favorite cote × 10 par victoire", () => {
    expect(scoreCompetitionPick({ winner_team_id: "FRA", favorite_team_id: "ITA" }, odds, "FRA", 1)).toEqual({
      points: 40 + 400,
      detail: { winnerPoints: 40, favoriteWins: 1, favoritePoints: 400 },
    });
    expect(scoreCompetitionPick({ winner_team_id: "ITA", favorite_team_id: "FRA" }, odds, null, 3).points).toBe(60);
  });
  it("victoires par équipe (nuls et matchs à venir exclus)", () => {
    const wins = winsByTeam([
      { home_team_id: "FRA", away_team_id: "ITA", home_score: 30, away_score: 10 },
      { home_team_id: "ITA", away_team_id: "FRA", home_score: 20, away_score: 20 },
      { home_team_id: "ITA", away_team_id: "FRA", home_score: null, away_score: null },
    ]);
    expect(wins.get("FRA")).toBe(1);
    expect(wins.get("ITA")).toBeUndefined();
  });
});

describe("divers", () => {
  it("points défi : 100 pour le premier, prorata ensuite", () => {
    expect(challengePoints(500, 500)).toBe(100);
    expect(challengePoints(333, 500)).toBe(67);
    expect(challengePoints(10, 0)).toBe(0);
  });
  it("cotes saisies nettoyées", () => {
    expect(sanitizeOdds({ H1: 3, D: 0, A4: 51, X: 2, H2: 2.5 })).toEqual({ H1: 3 });
  });
});
