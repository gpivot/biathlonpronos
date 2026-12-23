import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/admin/fetchAll";
import { normalizeLabel } from "@/lib/admin/csv";
import type { Draw } from "../scoring/rules";
import { fromParisWallTime } from "@/lib/displayTimeZone";
import { defaultRoundLocks, firstRoundPairs, type DrawLine } from "./drawImport";

/**
 * Enregistre le tableau d'un tournoi : joueurs (base générale, créés au besoin), engagés (tête de
 * série, entrée, cote) et matchs du 1er tour. Refusé dès qu'un résultat du tableau est saisi :
 * le tableau remplace alors tout ce qui existait (engagés et matchs de ce tableau).
 */
export async function importDraw(admin: SupabaseClient, tournamentId: string, draw: Draw, lines: DrawLine[]): Promise<{ created: number; roundsCreated: boolean }> {
  const { count } = await admin
    .from("matches")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId)
    .eq("draw", draw)
    .not("winner_id", "is", null);
  if ((count ?? 0) > 0) throw new Error("Des résultats sont déjà saisis dans ce tableau : import impossible.");

  const nations = [...new Set(lines.map((l) => l.nation).filter((n): n is string => !!n))];
  if (nations.length > 0) {
    const { error } = await admin.from("nations").upsert(nations.map((code) => ({ code, name: code })), { onConflict: "code", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }

  // Joueurs : retrouvés par prénom + nom (sans accents ni majuscules), sinon créés.
  const key = (first: string, last: string) => normalizeLabel(`${first}|${last}`);
  const existing = await fetchAll<{ id: string; first_name: string; last_name: string }>((from, to) =>
    admin.from("players").select("id, first_name, last_name").eq("draw", draw).order("id").range(from, to)
  );
  const idByKey = new Map(existing.map((p) => [key(p.first_name, p.last_name), p.id]));
  const missing = lines.filter((l) => !idByKey.has(key(l.firstName, l.lastName)));
  if (missing.length > 0) {
    const { data, error } = await admin
      .from("players")
      .insert(missing.map((l) => ({ first_name: l.firstName, last_name: l.lastName, nation_code: l.nation, draw })))
      .select("id, first_name, last_name");
    if (error) throw new Error(error.message);
    for (const p of data ?? []) idByKey.set(key(p.first_name, p.last_name), p.id);
  }
  const idOf = (l: DrawLine) => idByKey.get(key(l.firstName, l.lastName))!;

  // Ancien tableau remplacé (aucun résultat saisi, vérifié plus haut).
  for (const table of ["matches", "entries"]) {
    const { error } = await admin.from(table).delete().eq("tournament_id", tournamentId).eq("draw", draw);
    if (error) throw new Error(error.message);
  }
  const { error: entriesError } = await admin.from("entries").insert(
    lines.map((l) => ({ tournament_id: tournamentId, player_id: idOf(l), draw, seed: l.seed, entry_type: l.entryType, odds: l.odds }))
  );
  if (entriesError) throw new Error(entriesError.message);
  const { error: matchesError } = await admin.from("matches").insert(
    firstRoundPairs(lines).map((p) => ({
      tournament_id: tournamentId,
      draw,
      round: 1,
      position: p.position,
      player1_id: idOf(p.top),
      player2_id: idOf(p.bottom),
    }))
  );
  if (matchesError) throw new Error(matchesError.message);

  // Horaires des tours proposés s'il n'y en a pas encore (modifiables dans l'admin).
  const { count: roundCount } = await admin.from("rounds").select("round", { count: "exact", head: true }).eq("tournament_id", tournamentId).eq("draw", draw);
  let roundsCreated = false;
  if ((roundCount ?? 0) === 0) {
    const { data: t } = await admin.from("tournaments").select("starts_on").eq("id", tournamentId).single();
    if (t) {
      const { error } = await admin.from("rounds").insert(
        defaultRoundLocks(t.starts_on, draw).map((r) => ({ tournament_id: tournamentId, draw, round: r.round, locks_at: fromParisWallTime(r.wallTime).toISOString() }))
      );
      if (error) throw new Error(error.message);
      roundsCreated = true;
    }
  }
  return { created: missing.length, roundsCreated };
}
