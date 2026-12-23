import { describe, expect, it } from "vitest";
import { parsePlayersCsv } from "../admin/import";

describe("import des joueurs", () => {
  it("lit les lignes, ignore l'en-tête, vérifie la cote", () => {
    const { rows, errors } = parsePlayersCsv("Équipe;Prénom;Nom;Poste;Cote\nFrance;Antoine;Dupont;Demi de mêlée;4\nIrlande\tJames\tLowe\tAilier\nFrance;Thomas;Ramos;Arrière;30");
    expect(rows).toEqual([
      { team: "France", first_name: "Antoine", last_name: "Dupont", position: "Demi de mêlée", odds: 4 },
      { team: "Irlande", first_name: "James", last_name: "Lowe", position: "Ailier", odds: null },
    ]);
    expect(errors).toEqual(["Ligne 4 : cote entre 1 et 20."]);
  });
});
