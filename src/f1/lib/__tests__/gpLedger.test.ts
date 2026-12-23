import { describe, expect, it } from "vitest";
import { buildGpLedger, raceOddsByDriver, type GpDriverRow } from "../gpLedger";

const row = (driver_id: string, odds: number, extra: Partial<GpDriverRow> = {}): GpDriverRow => ({
  driver_id,
  odds,
  quali_pos: null,
  grid_pos: null,
  sprint_grid_pos: null,
  sprint_pos: null,
  race_pos: null,
  race_status: null,
  ...extra,
});

describe("grand livre d'un Grand Prix", () => {
  const rows = [
    row("ver", 2, { quali_pos: 3, grid_pos: 3, race_pos: 1 }),
    row("nor", 3, { quali_pos: 1, grid_pos: 1, race_pos: 2 }),
    row("gas", 25, { quali_pos: 12, grid_pos: 12, race_pos: 4 }),
    row("alo", 30, { quali_pos: 18, grid_pos: 99, race_status: "dnf" }),
  ];

  it("cotes de grille : +1 par place, départ des stands = dernier (4 voitures)", () => {
    const odds = raceOddsByDriver(rows);
    expect(odds.get("ver")).toBe(4);
    expect(odds.get("nor")).toBe(3);
    expect(odds.get("gas")).toBe(36);
    expect(odds.get("alo")).toBe(33);
  });

  it("course, pole et rien pour le sprint sans résultat", () => {
    const ledger = buildGpLedger(rows, [
      { user_id: "u", kind: "race", slot: 1, driver_id: "ver" },
      { user_id: "u", kind: "race", slot: 2, driver_id: "gas" },
      { user_id: "u", kind: "race", slot: 3, driver_id: "alo" },
      { user_id: "u", kind: "pole", slot: 1, driver_id: "gas" },
      { user_id: "u", kind: "sprint", slot: 1, driver_id: "ver" },
    ]);
    const race = ledger.find((l) => l.kind === "race")!;
    // ver 4 × 25 = 100, gas 36 × 10 = 360, alo abandon 0 ; pas de bonus.
    expect(race.points).toBe(460);
    expect(ledger.find((l) => l.kind === "pole")!.points).toBe(-20);
    expect(ledger.some((l) => l.kind === "sprint")).toBe(false);
  });

  it("sprint : cote de la grille du sprint × barème du relais", () => {
    const sprintRows = [row("a", 5, { sprint_grid_pos: 4, sprint_pos: 2 }), row("b", 2, { sprint_grid_pos: 1, sprint_pos: 1 })];
    const [l] = buildGpLedger(sprintRows, [{ user_id: "u", kind: "sprint", slot: 1, driver_id: "a" }]);
    expect(l.points).toBe(8 * 6);
  });
});
