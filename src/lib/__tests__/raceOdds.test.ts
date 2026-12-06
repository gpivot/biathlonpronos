import { describe, expect, it } from "vitest";
import { applyRaceOdds } from "../raceOdds";

describe("applyRaceOdds", () => {
  const base = [
    { athlete_id: "a", value: 20 },
    { athlete_id: "b", value: 30 },
    { athlete_id: null, value: 12 },
  ];

  it("remplace la cote de base par la cote propre à la course, sans toucher les autres", () => {
    const result = applyRaceOdds(base, new Map([["a", 35]]));
    expect(result).toEqual([
      { athlete_id: "a", value: 35 },
      { athlete_id: "b", value: 30 },
      { athlete_id: null, value: 12 },
    ]);
    expect(base[0].value).toBe(20);
  });

  it("renvoie les cotes de base telles quelles sans cote propre à la course", () => {
    expect(applyRaceOdds(base, new Map())).toBe(base);
  });
});
