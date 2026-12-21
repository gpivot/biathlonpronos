import type { PickKind, RaceStatus } from "./scoring/rules";

export interface GrandPrix {
  id: string;
  season: number;
  round: number;
  name: string;
  country_code: string | null;
  circuit: string | null;
  quali_at: string | null;
  sprint_at: string | null;
  race_at: string;
}

export const GP_COLUMNS = "id, season, round, name, country_code, circuit, quali_at, sprint_at, race_at";

export interface GpDriverInfo {
  driver_id: string;
  odds: number;
  quali_pos: number | null;
  grid_pos: number | null;
  sprint_grid_pos: number | null;
  sprint_pos: number | null;
  race_pos: number | null;
  race_status: RaceStatus | null;
  drivers: { first_name: string; last_name: string; code: string | null } | null;
  teams: { name: string; color: string | null } | null;
}

export const GP_DRIVER_COLUMNS =
  "driver_id, odds, quali_pos, grid_pos, sprint_grid_pos, sprint_pos, race_pos, race_status, drivers(first_name, last_name, code), teams(name, color)";

/** Heure de fermeture d'un prono : qualifications (pole), sprint, course. */
export function lockTime(gp: GrandPrix, kind: PickKind): string | null {
  return kind === "pole" ? gp.quali_at : kind === "sprint" ? gp.sprint_at : gp.race_at;
}

export function isLocked(gp: GrandPrix, kind: PickKind, now: Date): boolean {
  const at = lockTime(gp, kind);
  return !at || new Date(at).getTime() <= now.getTime();
}

/** Épreuves d'un Grand Prix dans l'ordre du week-end (sprint, qualifications, course). */
export function gpKinds(gp: GrandPrix): PickKind[] {
  const kinds: { kind: PickKind; at: string | null }[] = [
    { kind: "sprint", at: gp.sprint_at },
    { kind: "pole", at: gp.quali_at },
    { kind: "race", at: gp.race_at },
  ];
  return kinds
    .filter((k) => k.at)
    .sort((a, b) => new Date(a.at!).getTime() - new Date(b.at!).getTime())
    .map((k) => k.kind);
}

/** Épreuve affichée par défaut : la prochaine encore ouverte, sinon la course. */
export function defaultKind(gp: GrandPrix, now: Date): PickKind {
  return gpKinds(gp).find((k) => !isLocked(gp, k, now)) ?? "race";
}

export function parseKind(value: string | undefined, gp: GrandPrix, now: Date): PickKind {
  const kinds = gpKinds(gp);
  return kinds.includes(value as PickKind) ? (value as PickKind) : defaultKind(gp, now);
}

export function driverName(d: { first_name: string; last_name: string } | null | undefined): string {
  return d ? `${d.first_name} ${d.last_name}` : "?";
}

/** Drapeau d'un pays à partir de son code ISO à 2 lettres (FR → 🇫🇷). */
export function flagEmoji(code: string | null | undefined): string {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return "🏁";
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
