import { categoryOf, type Category, type Draw, type Round } from "./scoring/rules";

export interface TennisPlayer {
  id: string;
  first_name: string;
  last_name: string;
  nation_code: string | null;
}

export interface EntryInfo {
  seed: number | null;
  entry_type: string;
  odds: number | null;
}

export interface MatchRow {
  id: string;
  draw: Draw;
  round: Round;
  position: number;
  player1_id: string | null;
  player2_id: string | null;
  starts_at: string | null;
  winner_id: string | null;
  sets1: number | null;
  sets2: number | null;
  outcome: "completed" | "retired" | "walkover" | null;
}

/** Lecture des paramètres d'adresse ?tableau=M|W&tour=1..7, avec des valeurs par défaut sûres. */
export function parseDrawParam(value: string | string[] | undefined): Draw {
  return value === "W" ? "W" : "M";
}

export function parseRoundParam(value: string | string[] | undefined, fallback: Round): Round {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n >= 1 && n <= 7 ? (n as Round) : fallback;
}

/** Tour à afficher par défaut : le premier tour encore ouvert, sinon le dernier tour programmé. */
export function defaultRound(rounds: { round: number; locks_at: string }[], now: Date): Round {
  const sorted = [...rounds].sort((a, b) => a.round - b.round);
  const open = sorted.find((r) => new Date(r.locks_at).getTime() > now.getTime());
  return ((open ?? sorted[sorted.length - 1])?.round ?? 1) as Round;
}

export function playerCategory(entry: EntryInfo | undefined): Category {
  return categoryOf(entry?.seed ?? null);
}

export function shortName(p: TennisPlayer | undefined): string {
  if (!p) return "";
  return `${p.first_name.charAt(0)}. ${p.last_name}`;
}
