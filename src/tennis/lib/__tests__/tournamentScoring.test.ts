import { describe, expect, it } from "vitest";
import { playerProgress, scoreTournamentPicks, type ScoredMatch } from "../tournamentScoring";

const m = (round: number, p1: string, p2: string, w: string, at: string, outcome: "completed" | "walkover" = "completed"): ScoredMatch => ({
  draw: "M",
  round: round as any,
  player1Id: p1,
  player2Id: p2,
  winnerId: w,
  outcome,
  finishedAt: at,
});

describe("pronos du tournoi", () => {
  // Mini-parcours : X (non tête de série, FRA) bat la TS 3 au 1er tour puis passe un forfait au 2e,
  // la TS 1 (ESP) bat Y puis Z, la TS 5 perd au 2e tour contre Z. 
  const matches = [
    m(1, "ts3", "x", "x", "2026-05-24T12:00:00Z"),
    m(1, "ts1", "y", "ts1", "2026-05-24T13:00:00Z"),
    m(1, "ts5", "w", "ts5", "2026-05-24T14:00:00Z"),
    m(2, "x", "v", "x", "2026-05-27T10:00:00Z", "walkover"),
    m(2, "ts5", "z", "z", "2026-05-27T11:00:00Z"),
    m(2, "ts1", "u", "ts1", "2026-05-27T12:00:00Z"),
  ];
  const entries = [
    { playerId: "ts1", draw: "M" as const, seed: 1, odds: 10, nation: "ESP" },
    { playerId: "ts3", draw: "M" as const, seed: 3, odds: 15, nation: "ITA" },
    { playerId: "ts5", draw: "M" as const, seed: 5, odds: 20, nation: "FRA" },
    { playerId: "x", draw: "M" as const, seed: null, odds: 45, nation: "FRA" },
    { playerId: "z", draw: "M" as const, seed: null, odds: 45, nation: "FRA" },
  ];

  it("parcours", () => {
    const p = playerProgress(matches);
    expect(p.get("x")).toEqual({ eliminatedAt: null, champion: false, wins: 2 });
    expect(p.get("ts3")).toEqual({ eliminatedAt: 1, champion: false, wins: 0 });
  });

  it("cotes, pépite, géant et nation", () => {
    const rows = scoreTournamentPicks(
      matches,
      entries,
      [
        { userId: "u1", draw: "M", kind: "odds", slot: 1, playerId: "ts3" },
        { userId: "u1", draw: "M", kind: "odds", slot: 2, playerId: "ts5" },
        { userId: "u1", draw: "M", kind: "odds", slot: 3, playerId: "ts1" },
        { userId: "u1", draw: "M", kind: "pepite", slot: 1, playerId: "x" },
        { userId: "u1", draw: "M", kind: "geant", slot: 1, playerId: "ts3" },
        { userId: "u2", draw: "M", kind: "geant", slot: 1, playerId: "ts5" },
        { userId: "u1", draw: "M", kind: "winner", slot: 1, playerId: "ts1" },
      ],
      [{ userId: "u1", nation: "FRA" }]
    );
    const get = (u: string, s: string) => rows.find((r) => r.user_id === u && r.source === s)?.points;
    expect(get("u1", "odds")).toBe(15 * 2 + 20 * 4); // TS1 encore en lice : 0 pour l'instant
    expect(get("u1", "pepite")).toBe(200);
    expect(get("u1", "geant")).toBe(200);
    expect(get("u2", "geant")).toBe(0);
    expect(get("u1", "winner")).toBeUndefined(); // pas encore de finale
    expect(get("u1", "nation")).toBe(10); // Z au 2e tour ; le forfait de X et le 1er tour ne comptent pas
  });

  it("vainqueur : +200 hors top 4", () => {
    const final = [m(7, "x", "ts1", "x", "2026-06-07T15:00:00Z")];
    const rows = scoreTournamentPicks(final, entries, [{ userId: "u", draw: "M", kind: "winner", slot: 1, playerId: "x" }], []);
    expect(rows[0].points).toBe(600);
  });
});
