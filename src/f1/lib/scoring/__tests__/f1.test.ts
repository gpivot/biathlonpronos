import { describe, expect, it } from "vitest";
import { finishingPos, gridOdds, polePoints, racePoints, scoreRacePick, sprintPoints, type RaceDriverResult } from "..";

describe("cote sur la grille", () => {
  it("+1 par place de recul, le poleman garde sa cote", () => {
    expect(gridOdds(3, 1, 22)).toBe(3);
    expect(gridOdds(3, 10, 22)).toBe(12);
    expect(gridOdds(20, 12, 22)).toBe(31);
  });
  it("plafond 50, jamais sous la cote de base, départ des stands = dernier", () => {
    expect(gridOdds(40, 20, 22)).toBe(50);
    expect(gridOdds(50, 1, 22)).toBe(50);
    expect(gridOdds(5, 99, 22)).toBe(26);
    expect(gridOdds(8, null, 22)).toBe(8);
  });
});

describe("barèmes", () => {
  it("course : cote × 25/18/13/10/7/5/4/3/2/1", () => {
    expect(racePoints(4, 1)).toBe(100);
    expect(racePoints(4, 10)).toBe(4);
    expect(racePoints(4, 11)).toBe(0);
    expect(racePoints(4, null)).toBe(0);
  });
  it("sprint : barème du relais biathlon, Top 5", () => {
    expect(sprintPoints(10, 1)).toBe(100);
    expect(sprintPoints(10, 2)).toBe(60);
    expect(sprintPoints(10, 5)).toBe(10);
    expect(sprintPoints(10, 6)).toBe(0);
  });
  it("pole : 100 à 0, −20 en Q2, −50 en Q1", () => {
    expect(polePoints(1)).toBe(100);
    expect(polePoints(2)).toBe(60);
    expect(polePoints(5)).toBe(15);
    expect(polePoints(6)).toBe(0);
    expect(polePoints(10)).toBe(0);
    expect(polePoints(11)).toBe(-20);
    expect(polePoints(16)).toBe(-20);
    expect(polePoints(17)).toBe(-50);
    expect(polePoints(null)).toBe(0);
  });
  it("abandon, disqualification, non partant : pas de place", () => {
    expect(finishingPos(3, "classified")).toBe(3);
    expect(finishingPos(3, null)).toBe(3);
    expect(finishingPos(3, "dsq")).toBeNull();
    expect(finishingPos(null, "dnf")).toBeNull();
  });
});

const results: RaceDriverResult[] = [
  { driverId: "a", odds: 2, pos: 1 },
  { driverId: "b", odds: 5, pos: 2 },
  { driverId: "c", odds: 20, pos: 3 },
  { driverId: "d", odds: 30, pos: 4 },
  { driverId: "e", odds: 10, pos: 5 },
  { driverId: "f", odds: 15, pos: 9 },
  { driverId: "g", odds: 40, pos: null },
];

describe("prono course", () => {
  it("points par pilote et bonus Top 5", () => {
    const s = scoreRacePick(["a", "b", "e"], results);
    expect(s.perDriver).toEqual({ a: 50, b: 90, e: 70 });
    expect(s.combo).toBe("top5");
    expect(s.total).toBe(210 + 50);
  });
  it("bonus Top 10 et aucun bonus avec un abandon", () => {
    expect(scoreRacePick(["a", "b", "f"], results).comboBonus).toBe(20);
    const s = scoreRacePick(["a", "b", "g"], results);
    expect(s.comboBonus).toBe(0);
    expect(s.total).toBe(140);
  });
  it("prono parfait (+200) à la place du bonus de combinaison", () => {
    // Meilleurs : c 260, d 300, b 90 (a 50, e 70).
    const s = scoreRacePick(["c", "d", "b"], results);
    expect(s.perfect).toBe(true);
    expect(s.comboBonus).toBe(0);
    expect(s.total).toBe(650 + 200);
  });
  it("bonus Top 3 sans prono parfait", () => {
    const s = scoreRacePick(["a", "b", "c"], results);
    expect(s.perfect).toBe(false);
    expect(s.comboBonus).toBe(100);
  });
});
