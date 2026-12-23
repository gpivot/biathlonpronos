import { describe, expect, it } from "vitest";
import {
  cardsForRound,
  cardPlayableRound,
  categoryOf,
  compareStandings,
  defaultOdds,
  firstTop8Eliminated,
  geantPoints,
  nationPoints,
  oddsPlayerPoints,
  pepitePoints,
  pepiteRevealed,
  roundCoefficient,
  scoreMatchPick,
  winnerPickPoints,
  type MatchResult,
} from "../index";

const match = (over: Partial<MatchResult>): MatchResult => ({
  draw: "M",
  round: 1,
  outcome: "completed",
  player1: { id: "p1", category: "A" },
  player2: { id: "p2", category: "C" },
  winnerId: "p1",
  sets1: 3,
  sets2: 0,
  ...over,
});

describe("catégories et coefficients", () => {
  it("têtes de série", () => {
    expect(categoryOf(1)).toBe("A");
    expect(categoryOf(8)).toBe("A");
    expect(categoryOf(9)).toBe("B");
    expect(categoryOf(32)).toBe("B");
    expect(categoryOf(null)).toBe("C");
  });
  it("coefficients par tour", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((r) => roundCoefficient(r as 1))).toEqual([1, 1, 1, 2, 2, 3, 3]);
  });
});

describe("points d'un match (tableau du règlement)", () => {
  it("perd sans set : 0 ; perd avec 1 ou 2 sets : 10, 20", () => {
    expect(scoreMatchPick(match({ sets1: 3, sets2: 0 }), { pickedId: "p2" }).points).toBe(0);
    expect(scoreMatchPick(match({ sets1: 3, sets2: 1 }), { pickedId: "p2" }).points).toBe(10);
    expect(scoreMatchPick(match({ sets1: 3, sets2: 2 }), { pickedId: "p2" }).points).toBe(20);
  });
  it("favori qui gagne : 40 messieurs, 30 dames", () => {
    expect(scoreMatchPick(match({}), { pickedId: "p1" }).points).toBe(40);
    expect(scoreMatchPick(match({ draw: "W", sets1: 2, sets2: 0 }), { pickedId: "p1" }).points).toBe(30);
  });
  it("outsider qui gagne : 70/100 messieurs, 60/90 dames", () => {
    const b = { id: "p1", category: "B" as const };
    expect(scoreMatchPick(match({ player1: b, player2: { id: "p2", category: "A" } }), { pickedId: "p1" }).points).toBe(70);
    expect(scoreMatchPick(match({ player1: { id: "p1", category: "C" }, player2: { id: "p2", category: "A" } }), { pickedId: "p1" }).points).toBe(100);
    expect(
      scoreMatchPick(match({ draw: "W", sets1: 2, sets2: 0, player1: b, player2: { id: "p2", category: "A" } }), { pickedId: "p1" }).points
    ).toBe(60);
    expect(
      scoreMatchPick(match({ draw: "W", sets1: 2, sets2: 0, player1: { id: "p1", category: "C" }, player2: { id: "p2", category: "A" } }), { pickedId: "p1" }).points
    ).toBe(90);
  });
  it("un outsider qui perd en 5 sets rapporte moins qu'un favori qui gagne", () => {
    expect(scoreMatchPick(match({ sets1: 3, sets2: 2 }), { pickedId: "p2" }).points).toBeLessThan(
      scoreMatchPick(match({ sets1: 3, sets2: 2 }), { pickedId: "p1" }).points
    );
  });
});

describe("exemples du règlement", () => {
  it("2e tour : non tête de série (C) bat la tête de série 20 (B) 3-2 = 70", () => {
    const r = match({ round: 2, player1: { id: "c", category: "C" }, player2: { id: "b", category: "B" }, winnerId: "c", sets1: 3, sets2: 2 });
    expect(scoreMatchPick(r, { pickedId: "c" }).points).toBe(70);
  });
  it("quart dames : la tête de série 2 perd 1-2 contre la 7 = 20", () => {
    const r = match({ draw: "W", round: 5, player1: { id: "s2", category: "A" }, player2: { id: "s7", category: "A" }, winnerId: "s7", sets1: 1, sets2: 2 });
    expect(scoreMatchPick(r, { pickedId: "s2" }).points).toBe(20);
  });
  it("demie messieurs avec carte Double : favori gagne 3-1 = 240", () => {
    const r = match({ round: 6, player2: { id: "p2", category: "A" }, sets1: 3, sets2: 1 });
    expect(scoreMatchPick(r, { pickedId: "p1", card: "double" }).points).toBe(240);
  });
  it("3 joueurs à cotes : cote 25 éliminé en quarts = 500", () => {
    expect(oddsPlayerPoints(25, { eliminatedAt: 5, champion: false })).toBe(500);
  });
  it("pépite éliminée au 3e tour (2 tours passés) = 200", () => {
    expect(pepitePoints(2)).toBe(200);
  });
});

describe("cartes, abandons, forfaits", () => {
  it("Triple en demie : ×9", () => {
    const r = match({ round: 6, player2: { id: "p2", category: "A" } });
    expect(scoreMatchPick(r, { pickedId: "p1", card: "triple" }).points).toBe(40 * 9);
  });
  it("Assurance : le bonus de victoire est marqué même en cas de défaite", () => {
    expect(scoreMatchPick(match({ sets1: 3, sets2: 1 }), { pickedId: "p2", card: "assurance" }).points).toBe(20);
    expect(scoreMatchPick(match({}), { pickedId: "p1", card: "assurance" }).points).toBe(40);
  });
  it("Sabotage : annule seulement un bonus outsider gagné", () => {
    const r = match({ player1: { id: "p1", category: "C" }, player2: { id: "p2", category: "A" } });
    const s = scoreMatchPick(r, { pickedId: "p1", sabotaged: true });
    expect(s.points).toBe(40);
    expect(s.sabotageApplied).toBe(true);
    expect(scoreMatchPick(match({}), { pickedId: "p1", sabotaged: true }).sabotageApplied).toBe(false);
  });
  it("abandon : le vainqueur est crédité des sets nécessaires, le perdant garde les siens", () => {
    const r = match({ outcome: "retired", sets1: 1, sets2: 1 });
    expect(scoreMatchPick(r, { pickedId: "p1" }).points).toBe(40);
    expect(scoreMatchPick(r, { pickedId: "p2" }).points).toBe(10);
  });
  it("forfait avant le match : annulé, aucun point", () => {
    const s = scoreMatchPick(match({ outcome: "walkover", sets1: 0, sets2: 0 }), { pickedId: "p1", card: "triple" });
    expect(s).toMatchObject({ points: 0, void: true });
  });
  it("cartes par quart du classement du tour, ex aequo groupés, rien à la finale", () => {
    const pts = new Map([
      ["a", 100], ["b", 90], ["c", 80], ["d", 70], ["e", 60], ["f", 50], ["g", 40], ["h", 30],
    ]);
    const cards = cardsForRound(1, pts);
    expect([...cards.values()]).toEqual(["triple", "triple", "double", "double", "assurance", "assurance", "sabotage", "sabotage"]);
    const ties = cardsForRound(2, new Map([["a", 50], ["b", 50], ["c", 50], ["d", 10]]));
    expect(ties.get("c")).toBe("triple");
    expect(ties.get("d")).toBe("sabotage");
    expect(cardsForRound(7, pts).size).toBe(0);
    expect(cardPlayableRound(6)).toBe(7);
    expect(cardPlayableRound(7)).toBeNull();
  });
});

describe("pronos tournoi et pronos cachés", () => {
  it("cotes : grille indicative et multiplicateurs", () => {
    expect([1, 3, 6, 12, 20, null].map(defaultOdds)).toEqual([10, 15, 20, 25, 30, 45]);
    expect(oddsPlayerPoints(10, { eliminatedAt: 1, champion: false })).toBe(20);
    expect(oddsPlayerPoints(40, { eliminatedAt: 7, champion: false })).toBe(1440);
    expect(oddsPlayerPoints(40, { eliminatedAt: null, champion: true })).toBe(2000);
    expect(oddsPlayerPoints(40, { eliminatedAt: null, champion: false })).toBe(0);
  });
  it("vainqueur : 400, +200 hors 4 premières têtes de série", () => {
    expect(winnerPickPoints("x", "x", 1)).toBe(400);
    expect(winnerPickPoints("x", "x", 5)).toBe(600);
    expect(winnerPickPoints("x", "x", null)).toBe(600);
    expect(winnerPickPoints("x", "y", 1)).toBe(0);
  });
  it("pépite révélée à l'élimination ou en 8es", () => {
    expect(pepiteRevealed({ eliminatedAt: null, champion: false }, 2)).toBe(false);
    expect(pepiteRevealed({ eliminatedAt: null, champion: false }, 3)).toBe(true);
    expect(pepiteRevealed({ eliminatedAt: 2, champion: false }, 1)).toBe(true);
  });
  it("géant aux pieds d'argile : première tête de série du top 8 éliminée", () => {
    const first = firstTop8Eliminated([
      { playerId: "s12", seed: 12, round: 1, finishedAt: "2027-05-24T10:00:00Z" },
      { playerId: "s5", seed: 5, round: 2, finishedAt: "2027-05-27T15:00:00Z" },
      { playerId: "s3", seed: 3, round: 2, finishedAt: "2027-05-27T12:00:00Z" },
    ]);
    expect(first).toBe("s3");
    expect(geantPoints("s3", first)).toBe(200);
    expect(geantPoints("s5", first)).toBe(0);
  });
  it("nation favorite : 10 pts par victoire à partir du 2e tour, forfaits exclus", () => {
    expect(
      nationPoints("FRA", [
        { nation: "FRA", round: 1, outcome: "completed" },
        { nation: "FRA", round: 2, outcome: "completed" },
        { nation: "FRA", round: 3, outcome: "retired" },
        { nation: "FRA", round: 4, outcome: "walkover" },
        { nation: "ESP", round: 2, outcome: "completed" },
      ])
    ).toBe(20);
  });
  it("départage", () => {
    const base = { points: 100, correctPicks: 10, outsiderBonuses: 2, foundMenWinner: false, foundWomenWinner: false };
    const rows = [
      { ...base, userId: "a" },
      { ...base, userId: "b", correctPicks: 11 },
      { ...base, userId: "c", foundWomenWinner: true },
      { ...base, userId: "d", foundMenWinner: true },
    ].sort(compareStandings);
    expect(rows.map((r) => r.userId)).toEqual(["b", "d", "c", "a"]);
  });
});
