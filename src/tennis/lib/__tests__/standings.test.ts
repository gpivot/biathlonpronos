import { describe, expect, it } from "vitest";
import { buildStandings } from "../standings";

describe("buildStandings", () => {
  it("additionne les points et départage", () => {
    const s = buildStandings([
      { user_id: "a", source: "match", draw: "M", points: 40, detail: { won: true, outsider: 0 } },
      { user_id: "b", source: "match", draw: "M", points: 20, detail: { won: false } },
      { user_id: "b", source: "match", draw: "W", points: 20, detail: { won: false } },
      { user_id: "c", source: "match", draw: "M", points: 40, detail: { won: true, outsider: 30 } },
      { user_id: "d", source: "match", draw: "M", points: 40, detail: { won: true, outsider: 0 } },
    ]);
    expect(s.map((x) => [x.userId, x.points, x.rank])).toEqual([
      ["c", 40, 1],
      ["a", 40, 2],
      ["d", 40, 2],
      ["b", 40, 4],
    ]);
  });
});
