import { describe, expect, it } from "vitest";
import { defaultRound, parseDrawParam, parseRoundParam, shortName } from "../draw";

describe("tableau tennis", () => {
  it("paramètres d'adresse", () => {
    expect(parseDrawParam("W")).toBe("W");
    expect(parseDrawParam("x")).toBe("M");
    expect(parseRoundParam("3", 1)).toBe(3);
    expect(parseRoundParam("9", 2)).toBe(2);
    expect(parseRoundParam(undefined, 1)).toBe(1);
  });
  it("tour par défaut : premier tour ouvert", () => {
    const rounds = [
      { round: 1, locks_at: "2027-05-24T09:00:00Z" },
      { round: 2, locks_at: "2027-05-26T09:00:00Z" },
    ];
    expect(defaultRound(rounds, new Date("2027-05-25T00:00:00Z"))).toBe(2);
    expect(defaultRound(rounds, new Date("2027-06-01T00:00:00Z"))).toBe(2);
    expect(defaultRound(rounds, new Date("2027-05-01T00:00:00Z"))).toBe(1);
    expect(defaultRound([], new Date())).toBe(1);
  });
  it("nom court", () => {
    expect(shortName({ id: "1", first_name: "Rafael", last_name: "Nadal", nation_code: "ESP" })).toBe("R. Nadal");
  });
});
