import { describe, expect, it } from "vitest";
import { stagesFromLeagueStart } from "../leagueStart";

describe("stagesFromLeagueStart", () => {
  const stages = [
    { id: "hochfilzen", starts_on: "2026-12-04" },
    { id: "kontiolahti", starts_on: "2026-11-27" },
    { id: "grand-bornand", starts_on: "2026-12-17" },
    { id: "oberhof", starts_on: "2027-01-07" },
  ];

  it("garde toutes les étapes sans étape de départ", () => {
    expect(stagesFromLeagueStart(stages, null)).toHaveLength(4);
  });

  it("ne garde que les étapes à partir de l'étape de départ", () => {
    const start = { stageId: "grand-bornand", location: "Le Grand-Bornand", startsOn: "2026-12-17" };
    expect(stagesFromLeagueStart(stages, start).map((s) => s.id)).toEqual(["grand-bornand", "oberhof"]);
  });
});
