import { describe, expect, it } from "vitest";
import { resultsCheck, startListCheck, startListEveAt } from "../admin/ibuAutoRules";
import { isIbuResultFinal } from "../admin/ibuResults";
import { defaultOddsFor, findSeasonAthlete, parsedRowsToEntries, sameStartList, titleCaseName } from "../admin/ibuAutoRules";

// Sprint femmes du Grand-Bornand : départ 14 h 15 à Paris (13:15 UTC), le jeudi 10/12/2026.
const sprint = { id: "r", format: "sprint", locks_at: "2026-12-10T13:15:00Z" };

describe("créneaux de la liste de départ", () => {
  it("la veille à 18 h, heure de Paris", () => {
    expect(startListEveAt(sprint.locks_at).toISOString()).toBe("2026-12-09T17:00:00.000Z");
    // Heure d'été : 18 h à Paris = 16 h UTC.
    expect(startListEveAt("2027-03-20T12:00:00Z").toISOString()).toBe("2027-03-19T17:00:00.000Z");
    expect(startListEveAt("2026-10-20T12:00:00Z").toISOString()).toBe("2026-10-19T16:00:00.000Z");
  });

  it("cherchée à partir de 18 h la veille tant que la liste IBU manque", () => {
    expect(startListCheck(sprint, false, new Date("2026-12-09T16:59:00Z"))).toBeNull();
    expect(startListCheck(sprint, false, new Date("2026-12-09T17:00:00Z"))).toBe("fetch");
    expect(startListCheck(sprint, false, new Date("2026-12-10T08:00:00Z"))).toBe("fetch");
    expect(startListCheck(sprint, true, new Date("2026-12-09T19:00:00Z"))).toBeNull();
  });

  it("contrôlée à H-2 même si la liste est là, jamais après le départ", () => {
    expect(startListCheck(sprint, true, new Date("2026-12-10T11:15:00Z"))).toBe("recheck");
    expect(startListCheck(sprint, true, new Date("2026-12-10T11:29:00Z"))).toBe("recheck");
    expect(startListCheck(sprint, true, new Date("2026-12-10T11:30:00Z"))).toBeNull();
    expect(startListCheck(sprint, false, new Date("2026-12-10T13:15:00Z"))).toBeNull();
  });

  it("relais et mass start compris, pas la poursuite (tirée du sprint)", () => {
    const at = new Date("2026-12-09T18:00:00Z");
    expect(startListCheck({ ...sprint, format: "relais_mixte" }, false, at)).toBe("fetch");
    expect(startListCheck({ ...sprint, format: "mass_start" }, false, at)).toBe("fetch");
    expect(startListCheck({ ...sprint, format: "poursuite" }, false, at)).toBeNull();
  });
});

describe("créneau des résultats", () => {
  it("sprint : de 65 min à 5 h après le départ", () => {
    expect(resultsCheck(sprint, new Date("2026-12-10T14:19:00Z"))).toBe(false);
    expect(resultsCheck(sprint, new Date("2026-12-10T14:20:00Z"))).toBe(true);
    expect(resultsCheck(sprint, new Date("2026-12-10T18:15:00Z"))).toBe(true);
    expect(resultsCheck(sprint, new Date("2026-12-10T18:16:00Z"))).toBe(false);
  });

  it("délai propre à chaque format", () => {
    const at = new Date("2026-12-10T13:55:00Z"); // départ + 40 min
    expect(resultsCheck({ ...sprint, format: "mass_start" }, at)).toBe(true);
    expect(resultsCheck({ ...sprint, format: "relais_mixte_simple" }, at)).toBe(true);
    expect(resultsCheck({ ...sprint, format: "individuel" }, at)).toBe(false);
    expect(resultsCheck({ ...sprint, format: "relais_h" }, at)).toBe(false);
  });

  it("classement définitif seulement au statut « Final »", () => {
    expect(isIbuResultFinal({ IsResult: true, Competition: { RaceId: "x", StartTime: "", StatusId: 11, StatusText: "Final", IsLive: false } })).toBe(true);
    expect(isIbuResultFinal({ IsResult: true, Competition: { RaceId: "x", StartTime: "", StatusId: 5, StatusText: "Running", IsLive: true } })).toBe(false);
    expect(isIbuResultFinal({ IsResult: true, Competition: { RaceId: "x", StartTime: "", StatusText: "Unofficial" } })).toBe(false);
    expect(isIbuResultFinal({ IsResult: false })).toBe(false);
  });
});

describe("biathlètes inconnus", () => {
  it("cote par défaut selon la nation", () => {
    expect(defaultOddsFor("NOR")).toBe(35);
    expect(defaultOddsFor("FRA")).toBe(40);
    expect(defaultOddsFor("swe")).toBe(40);
    expect(defaultOddsFor("ITA")).toBe(50);
  });

  it("noms IBU en majuscules remis en forme", () => {
    expect(titleCaseName("OEBERG")).toBe("Oeberg");
    expect(titleCaseName("DE LORENZI")).toBe("De Lorenzi");
    expect(titleCaseName("JACQUELIN-X")).toBe("Jacquelin-X");
    expect(titleCaseName("Elvira")).toBe("Elvira");
  });

  it("retrouve le biathlète du jeu malgré la translittération IBU", () => {
    const athletes = [
      { id: "a", first_name: "Elvira", last_name: "Öberg", nation_code: "SWE", sex: "F" },
      { id: "b", first_name: "Hanna", last_name: "Öberg", nation_code: "SWE", sex: "F" },
    ];
    expect(findSeasonAthlete({ firstName: "Elvira", lastName: "OEBERG", nation: "SWE" }, athletes).athlete?.id).toBe("a");
    expect(findSeasonAthlete({ firstName: "Ingrid", lastName: "TANDREVOLD", nation: "NOR" }, athletes)).toEqual({ athlete: null, ambiguous: false });
  });
});

describe("liste de départ inchangée", () => {
  it("compare positions et source", () => {
    const saved = [
      { id: "a", position: 1, source: "ibu" },
      { id: "b", position: 2, source: "ibu" },
    ];
    expect(sameStartList(saved, [{ id: "a", position: 1 }, { id: "b", position: 2 }])).toBe(true);
    expect(sameStartList(saved, [{ id: "a", position: 2 }, { id: "b", position: 1 }])).toBe(false);
    expect(sameStartList(saved, [{ id: "a", position: 1 }])).toBe(false);
    expect(sameStartList(saved.map((s) => ({ ...s, source: "general" })), [{ id: "a", position: 1 }, { id: "b", position: 2 }])).toBe(false);
  });
});

describe("saisie des résultats", () => {
  it("lignes du CSV → saisie, comme le formulaire", () => {
    const entries = parsedRowsToEntries(
      { a: { rank: "1", timeGapSeconds: "0", shootings: "0+0", penaltyLaps: "0", skiRank: "", isGachette: true } },
      "athlete",
      "sprint"
    );
    expect(entries).toEqual([
      { athleteId: "a", nationCode: undefined, rank: 1, timeGapSeconds: 0, shootings: [0, 0], penaltyLaps: 0, skiRank: null, isGachette: true },
    ]);
  });
});

describe("carte Fusée : top 3 du temps de ski", () => {
  it("lit les trois premiers de l'onglet « Ski Time »", async () => {
    const { skiPodium } = await import("../admin/ibuResults");
    const podium = skiPodium([
      { Rank: "1", IBUId: "wright" },
      { Rank: "2", IBUId: "samuelsson" },
      { Rank: "2", IBUId: "botn" },
      { Rank: "4", IBUId: "giacomel" },
      { Rank: null, IBUId: "dnf", IRM: "DNF" },
    ]);
    // Ex aequo à la 2e place : les deux comptent 2e, pas de 3e.
    expect([...podium.entries()]).toEqual([
      ["wright", 1],
      ["samuelsson", 2],
      ["botn", 2],
    ]);
  });
});
