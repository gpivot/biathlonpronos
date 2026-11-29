import { describe, expect, it } from "vitest";
import { countRaceWins, countStageWins, mondayOf, NO_BADGES, pickFreshStageId, splitStageWins, stageWinners, winnersByStage } from "../playerBadges";

describe("victoires de course des joueurs", () => {
  it("compte le meilleur pronostiqueur de chaque course", () => {
    const wins = countRaceWins([
      { userId: "a", raceId: "r1", points: 120 },
      { userId: "b", raceId: "r1", points: 80 },
      { userId: "b", raceId: "r2", points: 60 },
      { userId: "a", raceId: "r2", points: 10 },
      { userId: "a", raceId: "r3", points: 30 },
    ]);
    expect(wins.get("a")).toBe(2);
    expect(wins.get("b")).toBe(1);
  });

  it("additionne les lignes d'un même joueur sur une course", () => {
    const wins = countRaceWins([
      { userId: "a", raceId: "r1", points: 50 },
      { userId: "a", raceId: "r1", points: 40 },
      { userId: "b", raceId: "r1", points: 80 },
    ]);
    expect(wins.get("a")).toBe(1);
    expect(wins.has("b")).toBe(false);
  });

  it("donne la victoire à tous les ex æquo, et à personne sans point", () => {
    const wins = countRaceWins([
      { userId: "a", raceId: "r1", points: 40 },
      { userId: "b", raceId: "r1", points: 40 },
      { userId: "a", raceId: "r2", points: 0 },
      { userId: "b", raceId: "r2", points: -10 },
      { userId: "c", raceId: null, points: 500 },
    ]);
    expect(wins.get("a")).toBe(1);
    expect(wins.get("b")).toBe(1);
    expect(wins.has("c")).toBe(false);
  });
});

describe("étapes gagnées des joueurs (dossard rouge)", () => {
  const races = [
    { id: "s1", stageId: "e1", finished: true },
    { id: "p1", stageId: "e1", finished: true },
    { id: "s2", stageId: "e2", finished: true },
    { id: "p2", stageId: "e2", finished: false },
  ];

  it("additionne les points de toutes les courses de l'étape", () => {
    const wins = countStageWins(
      [
        { userId: "a", raceId: "s1", points: 100 },
        { userId: "b", raceId: "s1", points: 60 },
        { userId: "b", raceId: "p1", points: 70 },
      ],
      races
    );
    expect(wins.get("b")).toBe(1);
    expect(wins.has("a")).toBe(false);
  });

  it("ne compte pas une étape pas encore terminée", () => {
    const wins = countStageWins([{ userId: "a", raceId: "s2", points: 100 }], races);
    expect(wins.size).toBe(0);
  });

  it("donne l'étape à tous les ex æquo, et à personne sans point", () => {
    const wins = countStageWins(
      [
        { userId: "a", raceId: "s1", points: 50 },
        { userId: "b", raceId: "p1", points: 50 },
      ],
      races
    );
    expect(wins.get("a")).toBe(1);
    expect(wins.get("b")).toBe(1);
    expect(countStageWins([{ userId: "a", raceId: "s1", points: 0 }], races).size).toBe(0);
  });
});

describe("dossard rouge de la dernière étape", () => {
  const stages = [
    { id: "s1", startsOn: "2026-11-27", countsInStandings: true, finished: true },
    { id: "x", startsOn: "2026-11-30", countsInStandings: false, finished: false },
    { id: "s2", startsOn: "2026-12-04", countsInStandings: true, finished: false },
  ];

  it("reste à côté du pseudo jusqu'au lundi de la semaine de l'étape suivante", () => {
    expect(pickFreshStageId(stages, new Date("2026-11-29T21:00:00Z"))).toBe("s1");
    // Dimanche 23h30 à Paris : toujours la semaine de l'étape gagnée.
    expect(pickFreshStageId(stages, new Date("2026-11-29T22:30:00Z"))).toBe("s1");
    // Lundi 30/11 (semaine de l'étape du 04/12) : il passe sur la 2e ligne.
    expect(pickFreshStageId(stages, new Date("2026-11-29T23:30:00Z"))).toBeNull();
  });

  it("reste en place s'il n'y a pas d'étape suivante, et rien avant la 1re étape terminée", () => {
    expect(pickFreshStageId([stages[0]], new Date("2027-04-01T12:00:00Z"))).toBe("s1");
    expect(pickFreshStageId([{ ...stages[0], finished: false }], new Date("2026-11-29T12:00:00Z"))).toBeNull();
  });

  it("calcule le lundi de la semaine", () => {
    expect(mondayOf("2026-12-04")).toBe("2026-11-30");
    expect(mondayOf("2026-11-30")).toBe("2026-11-30");
    expect(mondayOf("2026-12-06")).toBe("2026-11-30");
  });

  it("sépare la victoire de la dernière étape des précédentes", () => {
    const b = { ...NO_BADGES, wonStageIds: ["s0", "s1"], stageWins: 2 };
    expect(splitStageWins(b, "s1")).toMatchObject({ freshStageWin: true, stageWins: 1 });
    expect(splitStageWins(b, null)).toMatchObject({ freshStageWin: false, stageWins: 2 });
  });

  it("donne l'étape avec les points des questions bonus", () => {
    const winners = stageWinners(
      [
        { userId: "a", raceId: "r1", points: 100 },
        { userId: "b", raceId: "r1", points: 90 },
        { userId: "b", raceId: "r1", points: 20 },
      ],
      [{ id: "r1", stageId: "s1", finished: true }]
    );
    expect(Array.from(winners.get("s1")!)).toEqual(["b"]);
  });
});

describe("dossard rouge d'une ligue", () => {
  it("revient au meilleur des membres de la ligue sur l'étape", () => {
    const totals = new Map([["s1", new Map([["a", 300], ["b", 250], ["c", 200]])]]);
    expect(Array.from(winnersByStage(totals).get("s1")!)).toEqual(["a"]);
    expect(Array.from(winnersByStage(totals, new Set(["b", "c"])).get("s1")!)).toEqual(["b"]);
    expect(winnersByStage(totals, new Set(["z"])).size).toBe(0);
  });
});
