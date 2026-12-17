import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/tennis/lib/supabase/server";
import { toParisWallTime } from "@/lib/displayTimeZone";
import { AdminForm, SubmitButton } from "@/app/(admin-biathlon)/admin/_components/AdminForm";
import { ROUNDS, ROUND_LABELS } from "@/tennis/lib/scoring/rules";
import { parseDrawParam, parseRoundParam } from "@/tennis/lib/draw";
import { saveRoundLocks, updateTournament } from "../../actions";
import { RoundResults, type AdminMatch } from "./RoundResults";
import { DrawImport } from "./DrawImport";

export const dynamic = "force-dynamic";
// Recherche par l'IA (tableau, résultats) depuis les actions de la page : jusqu'à quelques minutes.
export const maxDuration = 300;

const inputClass = "rounded border border-border bg-bg px-2 py-1.5 text-sm";

/** Admin d'un tournoi : réglages, fermeture des tours, résultats tour par tour (saisie ou IA). */
export default async function TennisAdminTournament({
  params,
  searchParams,
}: {
  params: { tournamentId: string };
  searchParams: { tableau?: string; tour?: string };
}) {
  const admin = createAdminClient();
  const id = params.tournamentId;
  const { data: tournament } = await admin.from("tournaments").select("*").eq("id", id).maybeSingle();
  if (!tournament) notFound();

  const draw = parseDrawParam(searchParams.tableau);
  const round = parseRoundParam(searchParams.tour, 1);
  const [{ data: rounds }, { data: matchRows }, { data: entries }, { count: entryCount }, { count: resultCount }] = await Promise.all([
    admin.from("rounds").select("round, locks_at").eq("tournament_id", id).eq("draw", draw),
    admin
      .from("matches")
      .select(
        "id, position, winner_id, player1_id, player2_id, outcome, sets1, sets2, p1:players!matches_player1_id_fkey(first_name, last_name, nation_code), p2:players!matches_player2_id_fkey(first_name, last_name, nation_code), match_predictions(count)"
      )
      .eq("tournament_id", id)
      .eq("draw", draw)
      .eq("round", round)
      .order("position"),
    admin.from("entries").select("player_id, seed").eq("tournament_id", id).eq("draw", draw).not("seed", "is", null),
    admin.from("entries").select("player_id", { count: "exact", head: true }).eq("tournament_id", id).eq("draw", draw),
    admin.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", id).eq("draw", draw).not("winner_id", "is", null),
  ]);
  const seedOf = new Map((entries ?? []).map((e) => [e.player_id, e.seed as number]));
  const player = (pid: string | null, p: any) => (pid && p ? { name: `${p.first_name} ${p.last_name}`, seed: seedOf.get(pid) ?? null, nation: p.nation_code } : null);
  const matches: AdminMatch[] = ((matchRows ?? []) as any[]).map((m) => ({
    id: m.id,
    position: m.position,
    player1: player(m.player1_id, m.p1),
    player2: player(m.player2_id, m.p2),
    winner: m.winner_id ? (m.winner_id === m.player1_id ? 1 : 2) : null,
    outcome: m.outcome,
    sets1: m.sets1,
    sets2: m.sets2,
    picks: m.match_predictions?.[0]?.count ?? 0,
  }));
  const lockOf = (r: number) => (rounds ?? []).find((x) => x.round === r)?.locks_at;
  const done = matches.filter((m) => m.winner).length;
  const tab = (d: string, r: number) => `/admin/tournois/${id}?tableau=${d}&tour=${r}`;

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin" className="text-sm text-text-dim">
        ← Tournois
      </Link>

      <AdminForm action={updateTournament} className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
        <input type="hidden" name="id" value={id} />
        <label className="flex flex-col gap-1 text-sm sm:col-span-2">
          Nom
          <input name="name" defaultValue={tournament.name} required className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Début
          <input type="date" name="starts_on" defaultValue={tournament.starts_on} required className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Fin
          <input type="date" name="ends_on" defaultValue={tournament.ends_on} required className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Fermeture des pronos du tournoi (heure de Paris)
          <input
            type="datetime-local"
            name="picks_lock_at"
            defaultValue={tournament.picks_lock_at ? toParisWallTime(new Date(tournament.picks_lock_at)) : ""}
            className={inputClass}
          />
        </label>
        <label className="flex items-center gap-2 self-end text-sm">
          <input type="checkbox" name="is_visible" defaultChecked={tournament.is_visible} />
          Visible des joueurs
        </label>
        <div className="sm:col-span-2">
          <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Enregistrer le tournoi</SubmitButton>
        </div>
      </AdminForm>

      <nav className="grid grid-cols-2 gap-2">
        {(["M", "W"] as const).map((d) => (
          <Link key={d} href={tab(d, round)} className={`rounded-xl py-2 text-center text-sm font-semibold ${d === draw ? "bg-ice text-on-ice" : "bg-card text-text-dim"}`}>
            {d === "M" ? "Messieurs" : "Dames"}
          </Link>
        ))}
      </nav>

      <DrawImport key={draw} tournamentId={id} draw={draw} entries={entryCount ?? 0} hasResults={(resultCount ?? 0) > 0} />

      <details className="rounded-xl border border-border bg-card p-4">
        <summary className="cursor-pointer text-sm font-semibold">
          Fermeture des pronos, tour par tour ({draw === "M" ? "messieurs" : "dames"}) : début du premier match du tour
        </summary>
        <AdminForm action={saveRoundLocks} className="mt-3 grid gap-2 sm:grid-cols-2">
          <input type="hidden" name="tournament_id" value={id} />
          <input type="hidden" name="draw" value={draw} />
          {ROUNDS.map((r) => (
            <label key={r} className="flex items-center justify-between gap-2 text-sm">
              {ROUND_LABELS[r]}
              <input
                type="datetime-local"
                name={`round_${r}`}
                defaultValue={lockOf(r) ? toParisWallTime(new Date(lockOf(r)!)) : ""}
                className={inputClass}
              />
            </label>
          ))}
          <div className="sm:col-span-2">
            <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Enregistrer les horaires</SubmitButton>
          </div>
        </AdminForm>
      </details>

      <nav className="flex flex-wrap gap-2">
        {ROUNDS.map((r) => (
          <Link
            key={r}
            href={tab(draw, r)}
            className={`rounded-full px-3 py-1.5 text-sm ${r === round ? "bg-gold font-semibold text-on-gold" : "bg-card text-text-dim"}`}
          >
            {ROUND_LABELS[r]}
          </Link>
        ))}
      </nav>

      <h2 className="text-lg font-bold">
        {ROUND_LABELS[round]} : {done} / {matches.length} résultat(s) saisi(s)
      </h2>
      {matches.length === 0 ? (
        <p className="text-sm text-text-dim">Aucun match dans ce tour : les matchs se créent quand les vainqueurs du tour précédent sont saisis.</p>
      ) : (
        <RoundResults key={`${draw}-${round}`} tournamentId={id} draw={draw} round={round} matches={matches} />
      )}
    </div>
  );
}
