import { describe, expect, it } from "vitest";
import { defaultRoundLocks, drawToCsv, firstRoundPairs, parseDrawCsv } from "../drawImport";

function sampleCsv(n = 128, tweak?: (i: number) => string | null) {
  const lines = ["Position;Prénom;Nom;Nation;TS;Entrée;Cote"];
  for (let i = 1; i <= n; i++) lines.push(tweak?.(i) ?? `${i};P${i};N${i};FRA;${i <= 32 ? i : ""};${i === 100 ? "LL" : i === 101 ? "q" : ""};`);
  return lines.join("\n");
}

describe("import du tableau", () => {
  it("lit 128 joueurs et applique la grille de cotes", () => {
    const { lines, errors } = parseDrawCsv(sampleCsv());
    expect(errors).toEqual([]);
    expect(lines[0]).toMatchObject({ firstName: "P1", seed: 1, odds: 10, entryType: "direct" });
    expect(lines[99]).toMatchObject({ entryType: "lucky_loser", odds: 50 });
    expect(lines[100]).toMatchObject({ entryType: "qualifier", odds: 45 });
    const pairs = firstRoundPairs(lines);
    expect(pairs).toHaveLength(64);
    expect([pairs[0].top.position, pairs[0].bottom.position, pairs[63].bottom.position]).toEqual([1, 2, 128]);
  });
  it("signale les erreurs", () => {
    const { errors } = parseDrawCsv(sampleCsv(128, (i) => (i === 5 ? "5;X;;FRANCE;40;ZZ;" : i === 6 ? "6;Y;N6;FRA;1;;" : null)));
    expect(errors.join("\n")).toMatch(/nom manquant/);
    expect(errors.join("\n")).toMatch(/tête de série 40/);
    expect(errors.join("\n")).toMatch(/inconnue/);
    expect(errors.join("\n")).toMatch(/code à 3 lettres/);
    expect(errors.join("\n")).toMatch(/même tête de série/);
    expect(parseDrawCsv(sampleCsv(10)).errors.join()).toMatch(/10 joueur/);
  });
  it("l'export se relit", () => {
    const { lines } = parseDrawCsv(sampleCsv());
    expect(parseDrawCsv(drawToCsv(lines)).lines).toEqual(lines);
  });
});

describe("horaires proposés", () => {
  it("suivent le calendrier type de Roland-Garros", () => {
    expect(defaultRoundLocks("2026-05-24", "M").map((r) => r.wallTime)).toEqual([
      "2026-05-24T11:00", "2026-05-27T11:00", "2026-05-29T11:00", "2026-05-31T11:00", "2026-06-02T11:00", "2026-06-05T11:00", "2026-06-07T11:00",
    ]);
    expect(defaultRoundLocks("2026-05-24", "W")[6].wallTime).toBe("2026-06-06T11:00");
  });
});
