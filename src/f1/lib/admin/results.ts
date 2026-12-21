/**
 * Aides de saisie de l'admin F1 (pures, testées) : ordre collé d'un classement (un pilote par
 * ligne) et import CSV des pilotes.
 */

export interface DriverRef {
  id: string;
  first_name: string;
  last_name: string;
  code: string | null;
  number: number | null;
}

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Retrouve un pilote d'après une ligne : code (VER), numéro (1), nom (Verstappen) ou prénom + nom. */
export function matchDriver(line: string, drivers: DriverRef[]): DriverRef | null {
  // « 1. VER », « P1 VER », « 1 Max Verstappen » : le rang en tête est ignoré.
  const cleaned = line.replace(/^\s*p?\d{1,2}\s*[.):\-]?\s+(?=\D)/i, "").trim();
  if (!cleaned) return null;
  const n = norm(cleaned);
  const upper = cleaned.toUpperCase();
  const byCode = drivers.filter((d) => d.code && d.code.toUpperCase() === upper);
  if (byCode.length === 1) return byCode[0];
  if (/^\d{1,2}$/.test(cleaned)) {
    const byNumber = drivers.filter((d) => d.number === Number(cleaned));
    if (byNumber.length === 1) return byNumber[0];
  }
  const byFull = drivers.filter((d) => norm(`${d.first_name} ${d.last_name}`) === n || norm(`${d.last_name} ${d.first_name}`) === n);
  if (byFull.length === 1) return byFull[0];
  const byLast = drivers.filter((d) => norm(d.last_name) === n);
  if (byLast.length === 1) return byLast[0];
  return null;
}

/**
 * Classement collé (un pilote par ligne, dans l'ordre) → place de chaque pilote. Les lignes non
 * reconnues ou en double sont renvoyées pour que l'admin les corrige (rien n'est enregistré).
 */
export function parseOrder(text: string, drivers: DriverRef[]): { positions: Map<string, number>; unknown: string[] } {
  const positions = new Map<string, number>();
  const unknown: string[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const d = matchDriver(line, drivers);
    if (!d || positions.has(d.id)) unknown.push(line);
    else positions.set(d.id, positions.size + 1);
  }
  return { positions, unknown };
}

export interface DriverCsvRow {
  first_name: string;
  last_name: string;
  code: string | null;
  number: number | null;
  nation_code: string | null;
  team: string | null;
  odds: number | null;
}

/**
 * Import CSV des pilotes : Prénom ; Nom ; Code ; Numéro ; Nation ; Écurie ; Cote (séparateur ; ou ,,
 * ligne d'en-tête facultative). Les colonnes après le nom sont facultatives.
 */
export function parseDriversCsv(text: string): { rows: DriverCsvRow[]; errors: string[] } {
  const rows: DriverCsvRow[] = [];
  const errors: string[] = [];
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  for (const [i, line] of lines.entries()) {
    const cells = line.split(line.includes(";") ? ";" : ",").map((c) => c.trim());
    if (i === 0 && /pr[ée]nom|first/i.test(cells[0] ?? "")) continue;
    const [first, last, code, number, nation, team, odds] = cells;
    if (!first || !last) {
      errors.push(`Ligne ${i + 1} : prénom et nom obligatoires.`);
      continue;
    }
    const oddsN = odds ? Number(odds) : null;
    if (oddsN != null && (!Number.isInteger(oddsN) || oddsN < 1 || oddsN > 50)) {
      errors.push(`Ligne ${i + 1} : cote entre 1 et 50.`);
      continue;
    }
    const codeU = code ? code.toUpperCase() : null;
    if (codeU && !/^[A-Z]{3}$/.test(codeU)) {
      errors.push(`Ligne ${i + 1} : code en 3 lettres (ex. VER).`);
      continue;
    }
    rows.push({
      first_name: first,
      last_name: last,
      code: codeU,
      number: number && /^\d{1,2}$/.test(number) ? Number(number) : null,
      nation_code: nation ? nation.toUpperCase() : null,
      team: team || null,
      odds: oddsN,
    });
  }
  return { rows, errors };
}
