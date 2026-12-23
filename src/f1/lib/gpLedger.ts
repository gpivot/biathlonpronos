import { finishingPos, gridOdds, polePoints, scoreRacePick, sprintPoints, type PickKind, type RaceStatus } from "./scoring";

export interface GpDriverRow {
  driver_id: string;
  odds: number;
  quali_pos: number | null;
  grid_pos: number | null;
  sprint_grid_pos: number | null;
  sprint_pos: number | null;
  race_pos: number | null;
  race_status: RaceStatus | null;
}

export interface PredictionRow {
  user_id: string;
  kind: PickKind;
  slot: number;
  driver_id: string;
}

export interface LedgerRow {
  user_id: string;
  kind: PickKind;
  points: number;
  detail: Record<string, unknown>;
}

/** Taille de la grille : nombre de pilotes avec une place sur la grille (sinon tous les engagés). */
function gridSize(rows: GpDriverRow[], key: "grid_pos" | "sprint_grid_pos"): number {
  const n = rows.filter((r) => r[key] != null).length;
  return n || rows.length;
}

/** Cotes de course (grille du dimanche) de tous les pilotes d'un Grand Prix. */
export function raceOddsByDriver(rows: GpDriverRow[]): Map<string, number> {
  const size = gridSize(rows, "grid_pos");
  return new Map(rows.map((r) => [r.driver_id, gridOdds(r.odds, r.grid_pos, size)]));
}

/** Cotes du sprint (grille du sprint). */
export function sprintOddsByDriver(rows: GpDriverRow[]): Map<string, number> {
  const size = gridSize(rows, "sprint_grid_pos");
  return new Map(rows.map((r) => [r.driver_id, gridOdds(r.odds, r.sprint_grid_pos, size)]));
}

/** Quelles épreuves du Grand Prix ont des résultats saisis. */
export function resultsAvailable(rows: GpDriverRow[]): Record<PickKind, boolean> {
  return {
    pole: rows.some((r) => r.quali_pos != null),
    sprint: rows.some((r) => r.sprint_pos != null),
    race: rows.some((r) => r.race_pos != null || (r.race_status != null && r.race_status !== "classified")),
  };
}

/**
 * Grand livre d'un Grand Prix : une ligne par joueur et par épreuve dont les résultats sont saisis
 * (pole, sprint, course). Un pilote choisi qui n'est pas au départ rapporte 0.
 */
export function buildGpLedger(rows: GpDriverRow[], predictions: PredictionRow[]): LedgerRow[] {
  const byDriver = new Map(rows.map((r) => [r.driver_id, r]));
  const available = resultsAvailable(rows);
  const raceOdds = raceOddsByDriver(rows);
  const sprintOdds = sprintOddsByDriver(rows);
  const raceResults = rows.map((r) => ({
    driverId: r.driver_id,
    odds: raceOdds.get(r.driver_id) ?? r.odds,
    pos: finishingPos(r.race_pos, r.race_status),
  }));

  const byUser = new Map<string, PredictionRow[]>();
  for (const p of predictions) byUser.set(p.user_id, [...(byUser.get(p.user_id) ?? []), p]);

  const out: LedgerRow[] = [];
  for (const [userId, picks] of byUser) {
    const race = picks.filter((p) => p.kind === "race").sort((a, b) => a.slot - b.slot);
    if (available.race && race.length > 0) {
      const ids = race.map((p) => p.driver_id);
      const s = scoreRacePick(ids, raceResults);
      out.push({
        user_id: userId,
        kind: "race",
        points: s.total,
        detail: {
          drivers: ids.map((id) => ({
            id,
            odds: raceOdds.get(id) ?? null,
            pos: finishingPos(byDriver.get(id)?.race_pos, byDriver.get(id)?.race_status),
            points: s.perDriver[id],
          })),
          combo: s.combo,
          comboBonus: s.comboBonus,
          perfect: s.perfect,
          perfectBonus: s.perfectBonus,
        },
      });
    }
    const sprint = picks.find((p) => p.kind === "sprint");
    if (available.sprint && sprint) {
      const r = byDriver.get(sprint.driver_id);
      const odds = sprintOdds.get(sprint.driver_id) ?? 0;
      const pos = r?.sprint_pos ?? null;
      out.push({ user_id: userId, kind: "sprint", points: r ? sprintPoints(odds, pos) : 0, detail: { driver: sprint.driver_id, odds, pos } });
    }
    const pole = picks.find((p) => p.kind === "pole");
    if (available.pole && pole) {
      const pos = byDriver.get(pole.driver_id)?.quali_pos ?? null;
      out.push({ user_id: userId, kind: "pole", points: polePoints(pos), detail: { driver: pole.driver_id, pos } });
    }
  }
  return out;
}
