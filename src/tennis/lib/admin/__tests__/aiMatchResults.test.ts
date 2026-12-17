import { describe, expect, it } from "vitest";
import { buildTennisAiPrompt, officialTennisSiteFor, parseTennisAiAnswer } from "../aiMatchResults";

describe("IA résultats tennis", () => {
  it("construit la demande avec les matchs et le site officiel", () => {
    const prompt = buildTennisAiPrompt({
      tournamentName: "Roland-Garros 2027",
      startsOn: "2027-05-23",
      endsOn: "2027-06-06",
      draw: "W",
      round: 1,
      matches: [{ index: 1, player1: "A B", player2: "C D" }],
    });
    expect(prompt).toContain("1. A B vs C D");
    expect(prompt).toContain("rolandgarros.com");
    expect(prompt).toContain("women's singles");
    expect(officialTennisSiteFor("Wimbledon")).toContain("wimbledon");
  });
  it("lit la réponse JSON et ignore les lignes invalides", () => {
    const text = 'Voici :\n```json\n{"matches":[{"index":1,"winner":2,"outcome":"retired","sets1":1,"sets2":1,"sources":["ATP Tour"]},{"index":2,"winner":null},{"index":"x"},{"index":3,"winner":1,"outcome":"walkover","sets1":0,"sets2":0}],"sources":[{"name":"ATP","url":"https://atptour.com"}],"notes":["ok"]}\n```';
    const r = parseTennisAiAnswer(text);
    expect(r.rows).toEqual([
      { index: 1, winner: 2, outcome: "retired", sets1: 1, sets2: 1, score: undefined, sources: ["ATP Tour"], disputed: false, note: undefined },
      { index: 2, winner: null, outcome: null, sets1: null, sets2: null, score: undefined, sources: [], disputed: false, note: undefined },
      { index: 3, winner: 1, outcome: "walkover", sets1: null, sets2: null, score: undefined, sources: [], disputed: false, note: undefined },
    ]);
    expect(r.sources).toHaveLength(1);
    expect(r.notes).toEqual(["ok"]);
  });
});
