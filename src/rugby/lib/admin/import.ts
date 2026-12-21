/** Ligne d'import des joueurs : Équipe ; Prénom ; Nom ; Poste ; Cote (séparateur ; , ou tabulation). */
export interface PlayerCsvRow {
  team: string;
  first_name: string;
  last_name: string;
  position: string | null;
  odds: number | null;
}

export function parsePlayersCsv(text: string): { rows: PlayerCsvRow[]; errors: string[] } {
  const rows: PlayerCsvRow[] = [];
  const errors: string[] = [];
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const cells = line.split(/[;\t]|,(?=\s*[^\s])/).map((c) => c.trim());
      if (i === 0 && /^(é|e)quipe$/i.test(cells[0] ?? "")) return; // ligne d'en-tête
      const [team, first, last, position, odds] = cells;
      if (!team || !first || !last) {
        errors.push(`Ligne ${i + 1} : équipe, prénom et nom obligatoires.`);
        return;
      }
      let o: number | null = null;
      if (odds) {
        o = Number(odds);
        if (!Number.isInteger(o) || o < 1 || o > 20) {
          errors.push(`Ligne ${i + 1} : cote entre 1 et 20.`);
          return;
        }
      }
      rows.push({ team, first_name: first, last_name: last, position: position || null, odds: o });
    });
  return { rows, errors };
}
