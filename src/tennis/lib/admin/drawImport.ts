import { normalizeLabel, parseCsv, toCsv } from "../../../lib/admin/csv";
import { defaultOdds, LUCKY_LOSER_ODDS } from "../scoring/tournament";

/**
 * Import du tableau d'un tournoi (TennisPronos) : un CSV par tableau, une ligne par joueur dans
 * l'ordre du tableau (de haut en bas). Les lignes 1 et 2 forment le match 1 du 1er tour, 3 et 4 le
 * match 2… Colonnes : Position ; Prénom ; Nom ; Nation ; TS ; Entrée (Q, WC, LL ou vide) ; Cote
 * (facultative : grille du règlement selon la tête de série, 50 pour un lucky loser).
 */

export const DRAW_SIZE = 128;
export const DRAW_HEADERS = ["Position", "Prénom", "Nom", "Nation", "TS", "Entrée", "Cote"];

export type EntryType = "direct" | "qualifier" | "wildcard" | "lucky_loser";

export interface DrawLine {
  position: number;
  firstName: string;
  lastName: string;
  nation: string | null;
  seed: number | null;
  entryType: EntryType;
  odds: number;
}

const ENTRY_CODES: Record<string, EntryType> = {
  "": "direct",
  q: "qualifier",
  wc: "wildcard",
  ll: "lucky_loser",
  qualifier: "qualifier",
  wildcard: "wildcard",
  "lucky loser": "lucky_loser",
  lucky_loser: "lucky_loser",
};

export const ENTRY_LABELS: Record<EntryType, string> = { direct: "", qualifier: "Q", wildcard: "WC", lucky_loser: "LL" };

function cell(row: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) {
    const v = row[normalizeLabel(k)];
    if (v != null && v.trim() !== "") return v.trim();
  }
  return "";
}

/** Lit le CSV du tableau ; renvoie les lignes ou la liste des erreurs à corriger. */
export function parseDrawCsv(text: string): { lines: DrawLine[]; errors: string[] } {
  const errors: string[] = [];
  const lines: DrawLine[] = [];
  const rows = parseCsv(text);
  rows.forEach((row, i) => {
    const at = `Ligne ${i + 2}`;
    const position = Number(cell(row, "Position") || i + 1);
    const firstName = cell(row, "Prénom", "First name");
    const lastName = cell(row, "Nom", "Last name");
    const nation = cell(row, "Nation").toUpperCase() || null;
    const seedText = cell(row, "TS", "Seed");
    const seed = seedText === "" ? null : Number(seedText);
    const entryCode = normalizeLabel(cell(row, "Entrée", "Entry"));
    const entryType = ENTRY_CODES[entryCode];
    const oddsText = cell(row, "Cote", "Odds");
    if (!Number.isInteger(position) || position < 1 || position > DRAW_SIZE) errors.push(`${at} : position ${position} hors du tableau (1 à ${DRAW_SIZE}).`);
    if (!lastName) errors.push(`${at} : nom manquant.`);
    if (seed != null && (!Number.isInteger(seed) || seed < 1 || seed > 32)) errors.push(`${at} : tête de série ${seedText} invalide (1 à 32).`);
    if (!entryType) errors.push(`${at} : entrée « ${cell(row, "Entrée", "Entry")} » inconnue (Q, WC, LL ou vide).`);
    if (nation && !/^[A-Z]{3}$/.test(nation)) errors.push(`${at} : nation « ${nation} » (code à 3 lettres attendu).`);
    const odds = oddsText === "" ? (entryType === "lucky_loser" ? LUCKY_LOSER_ODDS : defaultOdds(seed)) : Number(oddsText);
    if (!Number.isInteger(odds) || odds < 2 || odds > 100) errors.push(`${at} : cote ${oddsText} invalide (2 à 100).`);
    lines.push({ position, firstName, lastName, nation, seed, entryType: entryType ?? "direct", odds });
  });
  if (lines.length !== DRAW_SIZE) errors.push(`${lines.length} joueur(s) au lieu de ${DRAW_SIZE}.`);
  const positions = new Set(lines.map((l) => l.position));
  if (positions.size !== lines.length) errors.push("Deux joueurs ont la même position.");
  const seeds = lines.map((l) => l.seed).filter((s): s is number => s != null);
  if (new Set(seeds).size !== seeds.length) errors.push("Deux joueurs ont la même tête de série.");
  const names = lines.map((l) => normalizeLabel(`${l.firstName} ${l.lastName}`));
  if (new Set(names).size !== names.length) errors.push("Un joueur apparaît deux fois.");
  lines.sort((a, b) => a.position - b.position);
  return { lines, errors };
}

/** CSV du tableau (export, ou réponse de l'IA à relire avant import). */
export function drawToCsv(lines: Array<Omit<DrawLine, "odds"> & { odds?: number | null }>): string {
  return toCsv(
    DRAW_HEADERS,
    lines.map((l) => [l.position, l.firstName, l.lastName, l.nation, l.seed, ENTRY_LABELS[l.entryType], l.odds])
  );
}

/** Matchs du 1er tour : positions 1-2 → match 1, 3-4 → match 2… */
export function firstRoundPairs(lines: DrawLine[]): Array<{ position: number; top: DrawLine; bottom: DrawLine }> {
  const byPosition = new Map(lines.map((l) => [l.position, l]));
  const pairs = [];
  for (let m = 1; m <= DRAW_SIZE / 2; m++) {
    const top = byPosition.get(2 * m - 1);
    const bottom = byPosition.get(2 * m);
    if (top && bottom) pairs.push({ position: m, top, bottom });
  }
  return pairs;
}

/**
 * Horaires de fermeture proposés à l'import (modifiables ensuite) : calendrier type d'un Grand
 * Chelem sur 15 jours (Roland-Garros), premier match à 11 h, heure de Paris. Jours après le début.
 */
const DEFAULT_ROUND_DAYS: Record<"M" | "W", number[]> = { M: [0, 3, 5, 7, 9, 12, 14], W: [0, 3, 5, 7, 9, 11, 13] };

export function defaultRoundLocks(startsOn: string, draw: "M" | "W"): Array<{ round: number; wallTime: string }> {
  return DEFAULT_ROUND_DAYS[draw].map((days, i) => {
    const d = new Date(`${startsOn}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return { round: i + 1, wallTime: `${d.toISOString().slice(0, 10)}T11:00` };
  });
}
