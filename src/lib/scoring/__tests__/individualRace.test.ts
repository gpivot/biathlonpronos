import { describe, expect, it } from "vitest";
import { computeAspirationBonus, computeIndividualRaceScore } from "../individualRace";
import type { AthleteRaceResult, IndividualRaceScoringInput } from "../types";

function baseInput(overrides: Partial<IndividualRaceScoringInput> = {}): IndividualRaceScoringInput {
  return {
    predictedAthleteIds: [],
    results: [],
    oddsByAthleteId: {},
    athleteTeamByAthleteId: {},
    specialRule: null,
    stageCoefficient: 1,
    bonusX2Active: false,
    card: { type: "none" },
    favoriteTeam: null,
    raceCountryCode: "FRA",
    ...overrides,
  };
}

describe("computeIndividualRaceScore — barème de base", () => {
  it("applique cote × multiplicateur de rang", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a"],
        results: [{ athleteId: "a", rank: 1 }],
        oddsByAthleteId: { a: 10 },
      })
    );
    expect(result.breakdown.base.a).toBe(250); // cote 10 × 25
    expect(result.total).toBe(250);
  });

  it("ne rapporte rien hors Top 10 en temps normal", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a"],
        results: [{ athleteId: "a", rank: 11 }],
        oddsByAthleteId: { a: 10 },
      })
    );
    expect(result.breakdown.base.a).toBe(0);
  });
});

describe("computeIndividualRaceScore — bonus de combinaison", () => {
  const athletes: AthleteRaceResult[] = [
    { athleteId: "a", rank: 1 },
    { athleteId: "b", rank: 2 },
    { athleteId: "c", rank: 3 },
  ];
  const odds = { a: 1, b: 1, c: 1 };

  it("bonus podium quand les 3 sont dans le Top 3", () => {
    const result = computeIndividualRaceScore(
      // z (4e, grosse cote) rapporte plus que a, b ou c : pas de Prono parfait ici.
      baseInput({
        predictedAthleteIds: ["a", "b", "c"],
        results: [...athletes, { athleteId: "z", rank: 4 }],
        oddsByAthleteId: { ...odds, z: 100 },
      })
    );
    expect(result.breakdown.combinationBonus).toBe(100);
  });

  it("bonus top5 (pas podium) quand le pire des 3 est 4e ou 5e", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b", "d"],
        results: [...athletes, { athleteId: "d", rank: 5 }],
        oddsByAthleteId: { ...odds, d: 1 },
      })
    );
    expect(result.breakdown.combinationBonus).toBe(50);
  });

  it("aucun bonus de combinaison si un des 3 est hors Top 10", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b", "z"],
        results: [...athletes, { athleteId: "z", rank: 15 }],
        oddsByAthleteId: { ...odds, z: 1 },
      })
    );
    expect(result.breakdown.combinationBonus).toBe(0);
  });
});

describe("computeIndividualRaceScore — prono parfait", () => {
  it("bonus de 200 quand le pronostic est la combinaison la plus rentable du Top 10", () => {
    const results: AthleteRaceResult[] = [
      { athleteId: "a", rank: 1 },
      { athleteId: "b", rank: 2 },
      { athleteId: "c", rank: 3 },
      { athleteId: "d", rank: 4 },
    ];
    // Cotes choisies pour que {a, c, d} rapporte plus que {a, b, c}.
    const odds = { a: 10, b: 1, c: 10, d: 10 };

    const result = computeIndividualRaceScore(
      baseInput({ predictedAthleteIds: ["a", "c", "d"], results, oddsByAthleteId: odds })
    );
    expect(result.breakdown.pronoParfaitBonus).toBe(200);

    const missed = computeIndividualRaceScore(
      baseInput({ predictedAthleteIds: ["a", "b", "c"], results, oddsByAthleteId: odds })
    );
    expect(missed.breakdown.pronoParfaitBonus).toBe(0);
  });

  it("le Prono parfait remplace le bonus Top 3, sans s'y ajouter", () => {
    const results: AthleteRaceResult[] = [
      { athleteId: "a", rank: 1 },
      { athleteId: "b", rank: 2 },
      { athleteId: "c", rank: 3 },
    ];
    const result = computeIndividualRaceScore(
      baseInput({ predictedAthleteIds: ["a", "b", "c"], results, oddsByAthleteId: { a: 1, b: 1, c: 1 } })
    );
    expect(result.breakdown.pronoParfaitBonus).toBe(200);
    expect(result.breakdown.combinationBonus).toBe(0);
    expect(result.total).toBe(25 + 18 + 13 + 200);
  });
});

describe("computeIndividualRaceScore — courses spéciales", () => {
  it("tour de péna : -20 par tour, par athlète pronostiqué", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a"],
        results: [{ athleteId: "a", rank: 5, penaltyLaps: 2 }],
        oddsByAthleteId: { a: 10 },
        specialRule: "tour_de_pena",
      })
    );
    expect(result.breakdown.base.a).toBe(70 - 40); // (7×10) - (2×20)
  });

  it("brouillard : malus égal au rang au-delà de la 10e place", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b"],
        results: [
          { athleteId: "a", rank: 13 },
          { athleteId: "b", rank: 48 },
        ],
        oddsByAthleteId: { a: 10, b: 10 },
        specialRule: "brouillard",
      })
    );
    expect(result.breakdown.base.a).toBe(-13);
    expect(result.breakdown.base.b).toBe(-48);
  });

  it("t'es collé(e) : malus croissant selon le nombre hors Top 10", () => {
    const results: AthleteRaceResult[] = [
      { athleteId: "a", rank: 1 },
      { athleteId: "e", rank: 2 },
      { athleteId: "b", rank: 15 },
      { athleteId: "c", rank: 20 },
    ];
    const odds = { a: 1, b: 1, c: 1, e: 1 };

    const oneOut = computeIndividualRaceScore(
      baseInput({ predictedAthleteIds: ["a", "e", "b"], results, oddsByAthleteId: odds, specialRule: "tes_colle" })
    );
    expect(oneOut.breakdown.specialMalus).toBe(-30);

    const twoOut = computeIndividualRaceScore(
      baseInput({ predictedAthleteIds: ["a", "b", "c"], results, oddsByAthleteId: odds, specialRule: "tes_colle" })
    );
    expect(twoOut.breakdown.specialMalus).toBe(-100);

    const threeOut = computeIndividualRaceScore(
      baseInput({ predictedAthleteIds: ["b", "c"], results, oddsByAthleteId: odds, specialRule: "tes_colle" })
    );
    expect(threeOut.breakdown.specialMalus).toBe(-300);

    const noBet = computeIndividualRaceScore(
      baseInput({ predictedAthleteIds: [], results, oddsByAthleteId: odds, specialRule: "tes_colle" })
    );
    expect(noBet.breakdown.specialMalus).toBe(-200);
  });
});

describe("computeIndividualRaceScore — cartes Fusée & Gâchette", () => {
  const results: AthleteRaceResult[] = [
    { athleteId: "a", rank: 1, skiRank: 2, isGachette: true },
    { athleteId: "b", rank: 2, skiRank: 1 },
    { athleteId: "c", rank: 25, skiRank: 3, isGachette: true },
  ];
  const odds = { a: 1, b: 1, c: 1 };

  it("plus aucun bonus sans carte", () => {
    const result = computeIndividualRaceScore(
      baseInput({ predictedAthleteIds: ["a", "b", "c"], results, oddsByAthleteId: odds, raceFormat: "poursuite" })
    );
    expect(result.breakdown.fuseeGachetteBonus).toBe(0);
    expect(result.total).toBe(25 + 18);
  });

  it("Fusée : 100 / 50 / 20 selon le temps de ski, cumulable, même hors Top 10", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b", "c"],
        results,
        oddsByAthleteId: odds,
        raceFormat: "poursuite",
        stageCards: { fusee: true, gachette: false },
      })
    );
    expect(result.breakdown.fuseeCardBonus).toBe(50 + 100 + 20);
    expect(result.breakdown.fuseeByAthlete).toEqual({ a: 50, b: 100, c: 20 });
    expect(result.total).toBe(25 + 18 + 170);
  });

  it("Gâchette : 100 par 20/20, 50 par 10/10 au sprint", () => {
    const input = { predictedAthleteIds: ["a", "b", "c"], results, oddsByAthleteId: odds, stageCards: { fusee: false, gachette: true } };
    expect(computeIndividualRaceScore(baseInput({ ...input, raceFormat: "mass_start" })).breakdown.gachetteCardBonus).toBe(200);
    expect(computeIndividualRaceScore(baseInput({ ...input, raceFormat: "sprint" })).breakdown.gachetteCardBonus).toBe(100);
  });

  it("ancienne case Fusée cochée = meilleur temps de ski", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a"],
        results: [{ athleteId: "a", rank: 1, isFusee: true }],
        oddsByAthleteId: { a: 1 },
        stageCards: { fusee: true, gachette: false },
      })
    );
    expect(result.breakdown.fuseeCardBonus).toBe(100);
  });

  it("doublées par le bonus ×2 perso : 100 devient 200", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b"],
        results: [
          { athleteId: "a", rank: 1, skiRank: 1, isGachette: true },
          { athleteId: "b", rank: 2, skiRank: 3 },
        ],
        oddsByAthleteId: { a: 10, b: 1 },
        raceFormat: "sprint",
        bonusX2Active: true,
        stageCards: { fusee: true, gachette: true },
      })
    );
    // Fusée 100 + 20, Gâchette 50 (10/10 au sprint) : 170, ×2 = 340.
    expect(result.breakdown.fuseeGachetteBonus).toBe(340);
    expect(result.breakdown.fuseeByAthlete).toEqual({ a: 100, b: 20 });
    expect(result.total).toBe(250 * 2 + 18 * 2 + 340);
  });

  it("jamais multipliés par les Mondiaux ni par Ça farte", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b"],
        results: [
          { athleteId: "a", rank: 1, skiRank: 1, isGachette: true },
          { athleteId: "b", rank: 2 },
        ],
        oddsByAthleteId: { a: 10, b: 1 },
        raceFormat: "individuel",
        stageCoefficient: 2,
        card: { type: "ca_farte", targetAthleteId: "a" },
        stageCards: { fusee: true, gachette: true },
      })
    );
    expect(result.perAthlete.a).toBe(750); // 250 × 3, sans les cartes
    expect(result.total).toBe(750 + 36 + 100 + 100);
  });

  it("4e choix : seuls les 3 biathlètes comptés en profitent", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b", "c", "d"],
        results: [
          { athleteId: "a", rank: 1 },
          { athleteId: "b", rank: 2 },
          { athleteId: "c", rank: 3 },
          { athleteId: "d", rank: 30, skiRank: 3 },
        ],
        oddsByAthleteId: { a: 10, b: 10, c: 10, d: 1 },
        card: { type: "balle_de_pioche" },
        stageCards: { fusee: true, gachette: false },
      })
    );
    expect(result.breakdown.droppedByBalleDePioche).toEqual(["d"]);
    expect(result.breakdown.fuseeGachetteBonus).toBe(0);
  });

  it("n'entrent plus dans le Prono parfait", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b", "c"],
        results: [
          { athleteId: "a", rank: 1 },
          { athleteId: "b", rank: 2 },
          { athleteId: "c", rank: 3 },
          { athleteId: "d", rank: 4, isGachette: true, skiRank: 1 },
        ],
        oddsByAthleteId: { a: 1, b: 1, c: 1, d: 3 },
      })
    );
    // d : 3 × 10 = 30 > c : 1 × 13 = 13 → le trio parfait est a, b, d (sans Fusée/Gâchette)
    expect(result.breakdown.pronoParfaitBonus).toBe(0);
  });
});

describe("computeIndividualRaceScore — Tour de péna, pronostic incomplet", () => {
  it("5 tours d'office (-100) par biathlète non pronostiqué", () => {
    const one = computeIndividualRaceScore(
      baseInput({ predictedAthleteIds: ["a"], results: [{ athleteId: "a", rank: 1, penaltyLaps: 0 }], oddsByAthleteId: { a: 10 }, specialRule: "tour_de_pena" })
    );
    expect(one.breakdown.specialMalus).toBe(-200);
    expect(one.breakdown.missingPicks).toBe(2);
    expect(one.total).toBe(250 - 200);
    const none = computeIndividualRaceScore(baseInput({ specialRule: "tour_de_pena" }));
    expect(none.total).toBe(-300);
  });

  it("aucun malus avec 3 biathlètes, ni hors Tour de péna", () => {
    const full = computeIndividualRaceScore(
      baseInput({ predictedAthleteIds: ["a", "b", "c"], results: [], specialRule: "tour_de_pena" })
    );
    expect(full.breakdown.specialMalus).toBe(0);
    expect(computeIndividualRaceScore(baseInput({ predictedAthleteIds: ["a"] })).breakdown.specialMalus).toBe(0);
  });
});

describe("computeIndividualRaceScore — coefficients et cartes", () => {
  it("coefficient ×2 Mondiaux/JO double les points", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a"],
        results: [{ athleteId: "a", rank: 1 }],
        oddsByAthleteId: { a: 10 },
        stageCoefficient: 2,
      })
    );
    expect(result.perAthlete.a).toBe(500);
  });

  it("bonus ×2 personnel et coefficient Mondiaux/JO ne se cumulent pas", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a"],
        results: [{ athleteId: "a", rank: 1 }],
        oddsByAthleteId: { a: 10 },
        stageCoefficient: 2,
        bonusX2Active: true,
      })
    );
    expect(result.perAthlete.a).toBe(500); // ×2, pas ×4
  });

  it('carte "Ça farte" triple les points d\'un seul athlète', () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b"],
        results: [
          { athleteId: "a", rank: 1 },
          { athleteId: "b", rank: 1 },
        ],
        oddsByAthleteId: { a: 10, b: 10 },
        card: { type: "ca_farte", targetAthleteId: "a" },
      })
    );
    expect(result.perAthlete.a).toBe(750); // 250 × 3
    expect(result.perAthlete.b).toBe(250);
  });

  it('carte "Ça farte" (×3) n\'est jamais cumulable avec un ×2 (coefficient, bonus perso ou Team Nation)', () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a"],
        results: [{ athleteId: "a", rank: 1 }],
        oddsByAthleteId: { a: 10 },
        stageCoefficient: 2, // ×2 Mondiaux/JO — ignoré pour l'athlète ciblé
        athleteTeamByAthleteId: { a: { nationCode: "FRA", sex: "F" } },
        favoriteTeam: { nationCode: "FRA", sex: "F" }, // Team Nation ×2 — ignoré aussi
        raceCountryCode: "FRA",
        card: { type: "ca_farte", targetAthleteId: "a" },
      })
    );
    expect(result.perAthlete.a).toBe(750); // 250 × 3, jamais × 6 ni × 9
    expect(result.breakdown.teamNationBoostedAthleteIds).toEqual([]);
  });

  it('carte "Balle de pioche" ne compte que les 3 meilleurs des 4 choix', () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b", "c", "d"],
        results: [
          { athleteId: "a", rank: 1 },
          { athleteId: "b", rank: 2 },
          { athleteId: "c", rank: 3 },
          { athleteId: "d", rank: 15 }, // le moins bon des 4, doit être exclu
          { athleteId: "z", rank: 4 }, // non pronostiqué, évite le Prono parfait
        ],
        oddsByAthleteId: { a: 10, b: 10, c: 10, d: 10, z: 100 },
        card: { type: "balle_de_pioche" },
      })
    );
    expect(result.breakdown.droppedByBalleDePioche).toEqual(["d"]);
    expect(result.perAthlete.d).toBeUndefined();
    expect(result.breakdown.combinationBonus).toBe(100); // podium sur les 3 comptés
  });

  it("4e choix + Ça farte : le ×3 sur un des 4 compte pour désigner les 3 meilleurs", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b", "c", "d"],
        results: [
          { athleteId: "a", rank: 1 },
          { athleteId: "b", rank: 2 },
          { athleteId: "c", rank: 3 },
          { athleteId: "d", rank: 4 },
          { athleteId: "z", rank: 5 },
        ],
        oddsByAthleteId: { a: 10, b: 10, c: 10, d: 10, z: 100 },
        card: { type: "balle_de_pioche", caFarteTargetAthleteId: "d" },
      })
    );
    // d : 4e (×10) à 10 = 100, triplé = 300. Trio a-b-d : 250 + 180 + 300 + Top 5 (50) = 780,
    // devant a-b-c : 250 + 180 + 130 + Top 3 (100) = 660.
    expect(result.breakdown.droppedByBalleDePioche).toEqual(["c"]);
    expect(result.perAthlete).toEqual({ a: 250, b: 180, d: 300 });
  });
});

describe("computeIndividualRaceScore — bonus Team Nation", () => {
  it("double les points de l'athlète de la nation/sexe favori(te) sur son étape", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a"],
        results: [{ athleteId: "a", rank: 1 }],
        oddsByAthleteId: { a: 10 },
        athleteTeamByAthleteId: { a: { nationCode: "FRA", sex: "F" } },
        favoriteTeam: { nationCode: "FRA", sex: "F" },
        raceCountryCode: "FRA",
      })
    );
    expect(result.perAthlete.a).toBe(500);
    expect(result.breakdown.teamNationBoostedAthleteIds).toEqual(["a"]);
  });

  it("ne s'applique pas hors de l'étape du pays favori", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a"],
        results: [{ athleteId: "a", rank: 1 }],
        oddsByAthleteId: { a: 10 },
        athleteTeamByAthleteId: { a: { nationCode: "FRA", sex: "F" } },
        favoriteTeam: { nationCode: "FRA", sex: "F" },
        raceCountryCode: "NOR",
      })
    );
    expect(result.perAthlete.a).toBe(250);
    expect(result.breakdown.teamNationBoostedAthleteIds).toEqual([]);
  });

  it("le doublement ne porte pas sur la carte Gâchette (points fixes)", () => {
    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a"],
        results: [{ athleteId: "a", rank: 1, isGachette: true }],
        oddsByAthleteId: { a: 10 },
        athleteTeamByAthleteId: { a: { nationCode: "FRA", sex: "F" } },
        favoriteTeam: { nationCode: "FRA", sex: "F" },
        raceCountryCode: "FRA",
        raceFormat: "poursuite",
        stageCards: { fusee: false, gachette: true },
      })
    );
    expect(result.perAthlete.a).toBe(500);
    expect(result.total).toBe(600);
  });
});

describe("computeIndividualRaceScore — prono parfait avec Balle de pioche", () => {
  it("s'évalue sur les 3 meilleurs des 4 choix, pas sur les 4", () => {
    const results: AthleteRaceResult[] = [
      { athleteId: "a", rank: 1 },
      { athleteId: "b", rank: 2 },
      { athleteId: "c", rank: 3 },
      { athleteId: "d", rank: 15 }, // le moins bon des 4, exclu par la carte
    ];
    const odds = { a: 10, b: 10, c: 10, d: 10 };

    const result = computeIndividualRaceScore(
      baseInput({
        predictedAthleteIds: ["a", "b", "c", "d"],
        results,
        oddsByAthleteId: odds,
        card: { type: "balle_de_pioche" },
      })
    );

    // {a, b, c} est la meilleure combinaison du Top 10 sur cette course.
    expect(result.breakdown.droppedByBalleDePioche).toEqual(["d"]);
    expect(result.breakdown.pronoParfaitBonus).toBe(200);
  });
});

describe("computeAspirationBonus", () => {
  const athleteTeamByAthleteId = {
    a: { nationCode: "FRA", sex: "F" as const },
    b: { nationCode: "FRA", sex: "F" as const },
    c: { nationCode: "FRA", sex: "F" as const },
    d: { nationCode: "NOR", sex: "F" as const },
  };
  const favoriteTeam = { nationCode: "FRA", sex: "F" as const };

  it("aucun bonus sous 2 athlètes de la nation favorite dans le Top 10", () => {
    const results: AthleteRaceResult[] = [{ athleteId: "a", rank: 1 }];
    expect(computeAspirationBonus(results, athleteTeamByAthleteId, favoriteTeam)).toBe(0);
  });

  it("20 / 50 / 100 selon le nombre d'athlètes classés Top 10", () => {
    const two: AthleteRaceResult[] = [
      { athleteId: "a", rank: 1 },
      { athleteId: "b", rank: 2 },
    ];
    expect(computeAspirationBonus(two, athleteTeamByAthleteId, favoriteTeam)).toBe(20);

    const three: AthleteRaceResult[] = [...two, { athleteId: "c", rank: 3 }];
    expect(computeAspirationBonus(three, athleteTeamByAthleteId, favoriteTeam)).toBe(50);

    const threePlusOther: AthleteRaceResult[] = [...three, { athleteId: "d", rank: 4 }];
    expect(computeAspirationBonus(threePlusOther, athleteTeamByAthleteId, favoriteTeam)).toBe(50);
  });
});

describe("computeIndividualRaceScore — carte Aspiration", () => {
  it("chaque choix compte une place plus haut, le 1er reste 1er, un 11e marque", () => {
    const input = baseInput({
      predictedAthleteIds: ["a", "b", "c"],
      results: [
        { athleteId: "a", rank: 1 },
        { athleteId: "b", rank: 5 },
        { athleteId: "c", rank: 11 },
      ],
      oddsByAthleteId: { a: 10, b: 10, c: 10 },
    });
    const without = computeIndividualRaceScore(input);
    const withCard = computeIndividualRaceScore({ ...input, card: { type: "aspiration" } });
    expect(withCard.breakdown.base.a).toBe(without.breakdown.base.a);
    expect(withCard.breakdown.base.b).toBeGreaterThan(without.breakdown.base.b);
    expect(without.breakdown.base.c).toBe(0);
    expect(withCard.breakdown.base.c).toBeGreaterThan(0);
    // Les 3 dans le Top 10 grâce à la carte : bonus de combinaison (ici le Prono parfait, qui le remplace).
    expect(without.breakdown.combinationBonus + without.breakdown.pronoParfaitBonus).toBe(0);
    expect(withCard.breakdown.combinationBonus + withCard.breakdown.pronoParfaitBonus).toBeGreaterThan(0);
  });
});

describe("computeIndividualRaceScore — Fête nationale", () => {
  const teams = {
    fra: { nationCode: "FRA", sex: "H" as const },
    fraF: { nationCode: "FRA", sex: "F" as const },
    nor: { nationCode: "NOR", sex: "H" as const },
  };
  const input = (overrides: Partial<IndividualRaceScoringInput> = {}) =>
    baseInput({
      predictedAthleteIds: ["perrot", "boe", "jacquelin"],
      results: [
        { athleteId: "boe", rank: 1 },
        { athleteId: "perrot", rank: 2 },
        { athleteId: "zz", rank: 3 },
        { athleteId: "jacquelin", rank: 12 },
      ],
      // zz (3e) rapporte plus que le trio : pas de Prono parfait ni de bonus de combinaison ici.
      oddsByAthleteId: { perrot: 8, boe: 4, jacquelin: 12, zz: 100 },
      athleteTeamByAthleteId: { perrot: teams.fra, jacquelin: teams.fra, boe: teams.nor },
      specialRule: "fete_nationale",
      nationalDayTeam: { nationCode: "FRA", sex: "H" },
      ...overrides,
    });

  it("double les points d'un biathlète de l'équipe favorite classé dans le Top 10", () => {
    const result = computeIndividualRaceScore(input());
    expect(result.perAthlete.perrot).toBe(8 * 18 * 2);
    expect(result.perAthlete.boe).toBe(4 * 25); // autre nation : inchangé
    expect(result.breakdown.nationalDayBoostedAthleteIds).toEqual(["perrot"]);
  });

  it("ne double rien hors Top 10 (même avec une carte Fusée)", () => {
    const result = computeIndividualRaceScore(
      input({
        results: [
          { athleteId: "boe", rank: 1 },
          { athleteId: "perrot", rank: 2 },
          { athleteId: "jacquelin", rank: 12, isFusee: true },
        ],
        stageCards: { fusee: true, gachette: false },
      })
    );
    expect(result.perAthlete.jacquelin).toBe(0);
    expect(result.breakdown.fuseeByAthlete).toEqual({ jacquelin: 100 });
    expect(result.breakdown.nationalDayBoostedAthleteIds).not.toContain("jacquelin");
  });

  it("exige la nation ET le sexe de l'équipe favorite", () => {
    const result = computeIndividualRaceScore(input({ nationalDayTeam: { nationCode: "FRA", sex: "F" } }));
    expect(result.perAthlete.perrot).toBe(8 * 18);
  });

  it("ne s'applique que sur une course Fête nationale et avec une équipe favorite", () => {
    expect(computeIndividualRaceScore(input({ specialRule: null })).perAthlete.perrot).toBe(8 * 18);
    expect(computeIndividualRaceScore(input({ nationalDayTeam: null })).perAthlete.perrot).toBe(8 * 18);
  });

  it("ne se cumule pas avec le bonus ×2 perso ni le coefficient Mondiaux/JO", () => {
    const withX2 = computeIndividualRaceScore(input({ bonusX2Active: true }));
    expect(withX2.perAthlete.perrot).toBe(8 * 18 * 2);
    expect(withX2.perAthlete.boe).toBe(4 * 25 * 2);
    const worlds = computeIndividualRaceScore(input({ stageCoefficient: 2 }));
    expect(worlds.perAthlete.perrot).toBe(8 * 18 * 2);
  });

  it("Ça farte reste à ×3 sur sa cible, jamais ×6", () => {
    const result = computeIndividualRaceScore(input({ card: { type: "ca_farte", targetAthleteId: "perrot" } }));
    expect(result.perAthlete.perrot).toBe(8 * 18 * 3);
    expect(result.breakdown.nationalDayBoostedAthleteIds).toEqual([]);
  });
});

describe("computeIndividualRaceScore — bonus ×2 sur les bonus de combinaison (10/12/2026)", () => {
  // Pronostic a (1er, cote 4), b (2e, cote 5), c (7e, cote 6) ; z (3e, cote 100) n'est pas choisi :
  // 100 + 90 + 24 = 214 pts au barème, bonus Top 10 de 20.
  const results: AthleteRaceResult[] = [
    { athleteId: "a", rank: 1 },
    { athleteId: "b", rank: 2 },
    { athleteId: "z", rank: 3 },
    { athleteId: "c", rank: 7 },
  ];
  const odds = { a: 4, b: 5, c: 6, z: 100 };
  const input = (o: Partial<IndividualRaceScoringInput> = {}) =>
    baseInput({ predictedAthleteIds: ["a", "b", "c"], results, oddsByAthleteId: odds, ...o });

  it("sans ×2 : 214 + 20 = 234", () => {
    expect(computeIndividualRaceScore(input()).total).toBe(234);
  });

  it("bonus ×2 perso : tout est doublé, bonus Top 10 compris (468, et non 448)", () => {
    const result = computeIndividualRaceScore(input({ bonusX2Active: true }));
    expect(result.total).toBe(468);
    // Le détail garde le montant simple du palier (sert à l'afficher Top 3/5/10).
    expect(result.breakdown.combinationBonus).toBe(20);
  });

  it("coefficient Mondiaux/JO : même chose, sans cumul avec le ×2 perso", () => {
    expect(computeIndividualRaceScore(input({ stageCoefficient: 2 })).total).toBe(468);
    expect(computeIndividualRaceScore(input({ stageCoefficient: 2, bonusX2Active: true })).total).toBe(468);
  });

  it("Prono parfait doublé : 200 devient 400", () => {
    // a, b, c sont cette fois les 3 meilleurs scores possibles du Top 10.
    const perfect = { a: 4, b: 5, c: 6, z: 1 };
    const without = computeIndividualRaceScore(input({ oddsByAthleteId: perfect }));
    const withX2 = computeIndividualRaceScore(input({ oddsByAthleteId: perfect, bonusX2Active: true }));
    expect(without.breakdown.pronoParfaitBonus).toBe(200);
    expect(without.total).toBe(214 + 200);
    expect(withX2.total).toBe(2 * (214 + 200));
  });
});

describe("computeIndividualRaceScore — Balle de pioche : trio au meilleur total (16/12/2026)", () => {
  // Cas relevé par Guillaume : 2e, 3e, 5e et 6e trouvés, Fête nationale, le 6e (équipe favorite) compte ×2.
  // 5e : 7 × 3 = 21 pts ; 6e : 5 × 5 × 2 = 50 pts, soit 29 de plus que le 5e.
  // 2-3-6 : bonus Top 10 (20) ; 2-3-5 : bonus Top 5 (50), 30 de plus. 2-3-5 gagne d'1 pt.
  const results: AthleteRaceResult[] = [
    { athleteId: "z", rank: 1 },
    { athleteId: "a", rank: 2 },
    { athleteId: "b", rank: 3 },
    { athleteId: "y", rank: 4 },
    { athleteId: "c", rank: 5 },
    { athleteId: "d", rank: 6 },
  ];
  const input = baseInput({
    predictedAthleteIds: ["a", "b", "c", "d"],
    results,
    oddsByAthleteId: { a: 2, b: 2, c: 3, d: 5, z: 50, y: 50 },
    athleteTeamByAthleteId: { d: { nationCode: "FRA", sex: "F" } },
    specialRule: "fete_nationale",
    nationalDayTeam: { nationCode: "FRA", sex: "F" },
    card: { type: "balle_de_pioche" },
  });

  it("garde 2-3-5 + bonus Top 5 plutôt que 2-3-6 + bonus Top 10", () => {
    const result = computeIndividualRaceScore(input);
    expect(result.breakdown.droppedByBalleDePioche).toEqual(["d"]);
    expect(result.breakdown.combinationBonus).toBe(50);
    expect(result.total).toBe(36 + 26 + 21 + 50); // 133, contre 36 + 26 + 50 + 20 = 132
  });

  it("à total égal ou inférieur, garde les 3 meilleurs scores individuels", () => {
    // 6e à cote 6 : 60 pts, 39 de plus que le 5e → 2-3-6 + Top 10 l'emporte (36 + 26 + 60 + 20 = 142).
    const result = computeIndividualRaceScore({ ...input, oddsByAthleteId: { ...input.oddsByAthleteId, d: 6 } });
    expect(result.breakdown.droppedByBalleDePioche).toEqual(["c"]);
    expect(result.total).toBe(142);
  });
});
