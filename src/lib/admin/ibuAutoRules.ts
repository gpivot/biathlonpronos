import { fromParisWallTime, toParisWallTime } from "../displayTimeZone";
import { RELAY_FORMATS } from "../raceFormats";
import { parseShootings, shootingCount } from "../shootings";
import { addDays } from "../weekStage";
import type { ResultEntryInput } from "./raceResults";
import { nameVariants, parseTimeGap, type ParsedResultsCsv } from "./resultsCsv";

/**
 * Règles (parties pures, testées) de la récupération automatique des listes de départ et des
 * résultats IBU : créneaux (raceAutomation.ts) et biathlètes inconnus (raceIbuSync.ts).
 */

export const START_LIST_AUTO_FORMATS = ["sprint", "individuel", "mass_start", ...RELAY_FORMATS];
/** Heure (Paris) de la veille à partir de laquelle la liste officielle est cherchée. */
export const START_LIST_EVE_TIME = "18:00";
/** Contrôle de la liste avant le départ (même moment que le rappel de pronostic). */
export const START_LIST_RECHECK_BEFORE_MS = 2 * 3600 * 1000;
/** Durée du créneau du contrôle H-2 (au moins un passage de la tâche). */
export const START_LIST_RECHECK_WINDOW_MS = 15 * 60 * 1000;

/**
 * Minutes entre le départ et la première lecture des résultats, par format : un peu avant la fin
 * habituelle de la course (les points n'attendent de toute façon que le statut « Final »). Réglé
 * d'après les délais de saisie de Guillaume en début de saison 2026-27 (médianes : sprint 97 min,
 * poursuite 50, individuel 110, mass start 47, relais 90-94, relais mixte simple 53).
 */
export const RESULTS_DELAY_MIN: Record<string, number> = {
  sprint: 65,
  poursuite: 35,
  individuel: 90,
  mass_start: 35,
  relais_h: 70,
  relais_f: 70,
  relais_mixte: 70,
  relais_mixte_simple: 40,
};
export const RESULTS_DEFAULT_DELAY_MIN = 40;
/** Au-delà, la tâche abandonne : la course reste « résultats à saisir » dans l'admin. */
export const RESULTS_GIVE_UP_MS = 5 * 3600 * 1000;

export interface AutomationRace {
  id: string;
  format: string;
  locks_at: string;
}

/** Instant (UTC) où commence la recherche de la liste officielle : la veille du départ, 18 h à Paris. */
export function startListEveAt(locksAt: string): Date {
  const raceDay = toParisWallTime(new Date(locksAt)).slice(0, 10);
  return fromParisWallTime(`${addDays(raceDay, -1)}T${START_LIST_EVE_TIME}`);
}

/**
 * Partie pure (testée) : faut-il lire la liste de départ IBU maintenant ? `hasIbuList` : la liste
 * officielle est déjà enregistrée. Renvoie le mode de lecture, ou null.
 */
export function startListCheck(race: AutomationRace, hasIbuList: boolean, now: Date): "fetch" | "recheck" | null {
  if (!START_LIST_AUTO_FORMATS.includes(race.format)) return null;
  const start = new Date(race.locks_at).getTime();
  const t = now.getTime();
  if (t >= start) return null;
  const recheckAt = start - START_LIST_RECHECK_BEFORE_MS;
  if (t >= recheckAt && t < recheckAt + START_LIST_RECHECK_WINDOW_MS) return "recheck";
  if (!hasIbuList && t >= startListEveAt(race.locks_at).getTime()) return "fetch";
  return null;
}

/** Partie pure (testée) : faut-il chercher les résultats de cette course (pas encore notée) maintenant ? */
export function resultsCheck(race: AutomationRace, now: Date): boolean {
  const start = new Date(race.locks_at).getTime();
  const delay = (RESULTS_DELAY_MIN[race.format] ?? RESULTS_DEFAULT_DELAY_MIN) * 60 * 1000;
  const t = now.getTime();
  return t >= start + delay && t <= start + RESULTS_GIVE_UP_MS;
}

/**
 * Cote donnée à un biathlète de la liste de départ ou du classement IBU qui n'a pas de cote dans
 * le jeu pour ce format (demande de Guillaume du 21/12/2026) : 35 pour un Norvégien, 40 pour un
 * Français ou un Suédois, 50 pour les autres.
 */
export const DEFAULT_ODDS_BY_NATION: Record<string, number> = { NOR: 35, FRA: 40, SWE: 40 };
export const DEFAULT_ODDS = 50;

export function defaultOddsFor(nationCode: string): number {
  return DEFAULT_ODDS_BY_NATION[nationCode.toUpperCase()] ?? DEFAULT_ODDS;
}

/** « OEBERG » → « Oeberg », « DE LORENZI » → « De Lorenzi », « SAMUELSSON-X » → « Samuelsson-X ». */
export function titleCaseName(value: string): string {
  const trimmed = value.trim();
  if (trimmed !== trimmed.toUpperCase()) return trimmed;
  return trimmed.toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (_, sep: string, letter: string) => sep + letter.toUpperCase());
}

export interface IbuAthlete {
  firstName: string;
  lastName: string;
  nation: string;
}

export interface SeasonAthlete {
  id: string;
  first_name: string;
  last_name: string;
  nation_code: string;
  sex: string;
}

/**
 * Partie pure (testée) : biathlète du jeu (même saison, même sexe) qui correspond au biathlète IBU,
 * noms comparés comme pour les listes de départ ; la nation départage les homonymes. null : à créer
 * (ou ambigu : `ambiguous` à true, on ne crée rien).
 */
export function findSeasonAthlete(entry: IbuAthlete, athletes: SeasonAthlete[]): { athlete: SeasonAthlete | null; ambiguous: boolean } {
  const wanted = new Set(nameVariants(`${entry.firstName} ${entry.lastName}`.trim()));
  let found = athletes.filter((a) =>
    [`${a.first_name} ${a.last_name}`, `${a.last_name} ${a.first_name}`].flatMap(nameVariants).some((k) => wanted.has(k))
  );
  if (found.length > 1) found = found.filter((a) => a.nation_code === entry.nation);
  if (found.length > 1) return { athlete: null, ambiguous: true };
  return { athlete: found[0] ?? null, ambiguous: false };
}

/** Partie pure (testée) : la liste lue est-elle identique à celle déjà enregistrée ? */
export function sameStartList(
  saved: { id: string; position: number; source: string }[],
  rows: { id: string; position: number }[]
): boolean {
  if (saved.length !== rows.length || saved.some((s) => s.source !== "ibu")) return false;
  const byId = new Map(saved.map((s) => [s.id, s.position]));
  return rows.every((r) => byId.get(r.id) === r.position);
}

/** Partie pure (testée) : lignes du CSV de résultats → saisie, comme le formulaire de l'admin. */
export function parsedRowsToEntries(
  rows: ParsedResultsCsv["rows"],
  mode: "athlete" | "nation",
  format: string
): ResultEntryInput[] {
  return Object.entries(rows).map(([id, row]) => ({
    athleteId: mode === "athlete" ? id : undefined,
    nationCode: mode === "athlete" ? undefined : id,
    rank: Number(row.rank),
    timeGapSeconds: parseTimeGap(row.timeGapSeconds) ?? undefined,
    shootings: parseShootings(row.shootings, shootingCount(format)) ?? undefined,
    penaltyLaps: row.penaltyLaps.trim() !== "" ? Number(row.penaltyLaps) : undefined,
    skiRank: Number(row.skiRank) > 0 ? Number(row.skiRank) : null,
    isGachette: row.isGachette,
  }));
}

