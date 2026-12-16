import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadSportPlayerIds } from "../sportPlayers";

/** Faux client : garde les filtres demandés et rend les lignes du sport, page par page. */
function fakeClient(rows: { user_id: string; sport: string }[], calls: string[]) {
  return {
    from(table: string) {
      calls.push(table);
      let sport = "";
      const query = {
        select: () => query,
        eq: (_col: string, value: string) => ((sport = value), query),
        order: () => query,
        range: async (from: number, to: number) => ({
          data: rows.filter((r) => r.sport === sport).slice(from, to + 1),
          error: null,
        }),
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

describe("joueurs d'un sport", () => {
  it("ne garde que les comptes du sport demandé, biathlon par défaut", async () => {
    const calls: string[] = [];
    const client = fakeClient(
      [
        { user_id: "a", sport: "biathlon" },
        { user_id: "b", sport: "velo" },
        { user_id: "c", sport: "biathlon" },
      ],
      calls
    );
    expect([...(await loadSportPlayerIds(client))].sort()).toEqual(["a", "c"]);
    expect([...(await loadSportPlayerIds(client, "velo"))]).toEqual(["b"]);
    expect(calls.every((t) => t === "player_sports")).toBe(true);
  });

  it("lit toutes les pages au-delà de 1000 joueurs", async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => ({ user_id: `u${i}`, sport: "biathlon" }));
    expect((await loadSportPlayerIds(fakeClient(rows, []))).size).toBe(2500);
  });
});
