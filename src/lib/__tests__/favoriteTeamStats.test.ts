import { describe, expect, it } from "vitest";
import { countFavoriteTeamPodiums } from "../favoriteTeamStats";

describe("victoires et podiums de l'équipe favorite", () => {
  const team = { nationCode: "FRA", sex: "F" };
  it("compte les biathlètes de la nation et du sexe, et les relais du même sexe", () => {
    const rows = [
      { rank: 1, athlete: { nation_code: "FRA", sex: "F" }, nationCode: null, raceSex: "F" },
      { rank: 3, athlete: { nation_code: "FRA", sex: "F" }, nationCode: null, raceSex: "F" },
      { rank: 1, athlete: { nation_code: "FRA", sex: "H" }, nationCode: null, raceSex: "H" },
      { rank: 2, athlete: { nation_code: "NOR", sex: "F" }, nationCode: null, raceSex: "F" },
      { rank: 2, athlete: null, nationCode: "FRA", raceSex: "F" },
      { rank: 1, athlete: null, nationCode: "FRA", raceSex: null },
      { rank: 4, athlete: { nation_code: "FRA", sex: "F" }, nationCode: null, raceSex: "F" },
      { rank: 6, athlete: { nation_code: "FRA", sex: "F" }, nationCode: null, raceSex: "F" },
    ];
    expect(countFavoriteTeamPodiums(rows, team)).toEqual({ wins: 1, podiums: 3, top5: 5 });
  });
  it("compte les Top 5 sans podium", () => {
    const rows = [
      { rank: 4, athlete: { nation_code: "FRA", sex: "F" }, nationCode: null, raceSex: "F" },
      { rank: 5, athlete: null, nationCode: "FRA", raceSex: "F" },
      { rank: 4, athlete: null, nationCode: "FRA", raceSex: "H" },
      { rank: 2, athlete: null, nationCode: "FRA", raceSex: null },
      { rank: 3, athlete: null, nationCode: "NOR", raceSex: null },
    ];
    // Relais hommes et mixte : Top 5 seulement, pas de podium pour France Femmes.
    expect(countFavoriteTeamPodiums(rows, team)).toEqual({ wins: 0, podiums: 0, top5: 4 });
  });
});
