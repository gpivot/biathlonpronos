import { describe, expect, it } from "vitest";
import { matchDriver, parseDriversCsv, parseOrder, type DriverRef } from "../results";

const drivers: DriverRef[] = [
  { id: "ver", first_name: "Max", last_name: "Verstappen", code: "VER", number: 1, },
  { id: "per", first_name: "Sergio", last_name: "Pérez", code: "PER", number: 11 },
  { id: "hul", first_name: "Nico", last_name: "Hülkenberg", code: "HUL", number: 27 },
];

describe("saisie d'un classement collé", () => {
  it("code, numéro, nom sans accents, rang en tête ignoré", () => {
    expect(matchDriver("VER", drivers)?.id).toBe("ver");
    expect(matchDriver("11", drivers)?.id).toBe("per");
    expect(matchDriver("Perez", drivers)?.id).toBe("per");
    expect(matchDriver("1. Nico Hulkenberg", drivers)?.id).toBe("hul");
    expect(matchDriver("P2 HUL", drivers)?.id).toBe("hul");
    expect(matchDriver("Hamilton", drivers)).toBeNull();
  });
  it("places dans l'ordre, lignes inconnues ou en double signalées", () => {
    const { positions, unknown } = parseOrder("HUL\nVER\n\nVER\nHamilton\nPER", drivers);
    expect(Object.fromEntries(positions)).toEqual({ hul: 1, ver: 2, per: 3 });
    expect(unknown).toEqual(["VER", "Hamilton"]);
  });
});

describe("import CSV des pilotes", () => {
  it("en-tête facultative, colonnes facultatives, erreurs par ligne", () => {
    const { rows, errors } = parseDriversCsv("Prénom;Nom;Code;Numéro;Nation;Écurie;Cote\nMax;Verstappen;ver;1;ned;Red Bull;2\nLando;Norris\nX;;;\nA;B;ABCD");
    expect(rows).toEqual([
      { first_name: "Max", last_name: "Verstappen", code: "VER", number: 1, nation_code: "NED", team: "Red Bull", odds: 2 },
      { first_name: "Lando", last_name: "Norris", code: null, number: null, nation_code: null, team: null, odds: null },
    ]);
    expect(errors).toHaveLength(2);
  });
});
