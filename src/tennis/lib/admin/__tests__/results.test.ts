import { describe, expect, it } from "vitest";
import { nextMatchSlot, scoreMatchPicks, validateResult } from "../results";

describe("validateResult", () => {
  it("accepte les scores possibles", () => {
    expect(validateResult("M", { winner: 1, outcome: "completed", sets1: 3, sets2: 1 })).toBeNull();
    expect(validateResult("W", { winner: 2, outcome: "completed", sets1: 0, sets2: 2 })).toBeNull();
    expect(validateResult("M", { winner: 2, outcome: "retired", sets1: 1, sets2: 1 })).toBeNull();
    expect(validateResult("M", { winner: 1, outcome: "walkover", sets1: null, sets2: null })).toBeNull();
  });
  it("refuse les scores impossibles", () => {
    expect(validateResult("M", { winner: 1, outcome: "completed", sets1: 2, sets2: 1 })).not.toBeNull();
    expect(validateResult("W", { winner: 1, outcome: "completed", sets1: 2, sets2: 2 })).not.toBeNull();
    expect(validateResult("W", { winner: 1, outcome: "retired", sets1: 2, sets2: 0 })).not.toBeNull();
    expect(validateResult("M", { winner: 1, outcome: "completed", sets1: null, sets2: 0 })).not.toBeNull();
  });
});

describe("nextMatchSlot", () => {
  it("envoie le vainqueur au bon match", () => {
    expect(nextMatchSlot(1, 1)).toEqual({ round: 2, position: 1, slot: 1 });
    expect(nextMatchSlot(1, 2)).toEqual({ round: 2, position: 1, slot: 2 });
    expect(nextMatchSlot(3, 15)).toEqual({ round: 4, position: 8, slot: 1 });
    expect(nextMatchSlot(7, 1)).toBeNull();
  });
});

describe("scoreMatchPicks", () => {
  const match = { draw: "M" as const, round: 1 as const, player1Id: "a", player2Id: "b", seed1: 1, seed2: null };
  it("note chaque prono avec le moteur du règlement", () => {
    const rows = scoreMatchPicks(match, { winner: 2, outcome: "completed", sets1: 2, sets2: 3 }, [
      { userId: "u1", pickedId: "a" },
      { userId: "u2", pickedId: "b", card: "double" },
      { userId: "u3", pickedId: "zz" },
    ]);
    expect(rows.map((r) => [r.user_id, r.points])).toEqual([
      ["u1", 20],
      ["u2", (30 + 10 + 60) * 2],
    ]);
  });
  it("forfait : 0 point", () => {
    const rows = scoreMatchPicks(match, { winner: 1, outcome: "walkover", sets1: null, sets2: null }, [{ userId: "u1", pickedId: "a" }]);
    expect(rows[0].points).toBe(0);
    expect(rows[0].detail.void).toBe(true);
  });
});
