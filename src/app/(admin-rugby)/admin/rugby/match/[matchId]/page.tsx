import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/rugby/lib/supabase/server";
import { AdminForm, SubmitButton } from "@/app/(admin-biathlon)/admin/_components/AdminForm";
import { CONFIG, flagFor, MATCH_COLUMNS, playerName, type Match } from "@/rugby/lib/match";
import { bandRange, outcomeOf, outcomesFor, OUTCOME_MULTIPLIER, type Outcome } from "@/teamsport/lib/scoring";
import { deleteMatch, fillMatchPlayers, recomputeMatch, removeMatchPlayer, saveMatchOdds, saveMatchResult, updateMatch } from "../../actions";
import { MatchFields } from "../../_components/MatchFields";

export const dynamic = "force-dynamic";

const cell = "w-16 rounded border border-border bg-bg px-1.5 py-1 text-center text-sm tabular-nums";

/** Admin d'un match : réglages, cotes des 9 issues, joueurs proposés, score et feuille de marque. */
export default async function RugbyAdminMatchPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const admin = createAdminClient();
  const { data: row } = await admin.from("matches").select(MATCH_COLUMNS).eq("id", matchId).maybeSingle();
  if (!row) notFound();
  const match = row as Match;
  const [{ data: entries }, { data: mps }, { count: pickCount }, { count: ledgerCount }] = await Promise.all([
    admin.from("competition_teams").select("team_id, teams(id, name, country_code)").eq("competition_id", match.competition_id),
    admin.from("match_players").select("player_id, team_id, odds, points_scored, players(first_name, last_name, position)").eq("match_id", matchId),
    admin.from("predictions").select("user_id", { count: "exact", head: true }).eq("match_id", matchId),
    admin.from("score_ledger").select("id", { count: "exact", head: true }).eq("match_id", matchId),
  ]);
  const teams = ((entries ?? []) as unknown as { teams: { id: string; name: string; country_code: string | null } }[]).map((e) => e.teams).filter(Boolean);
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const home = teamById.get(match.home_team_id);
  const away = teamById.get(match.away_team_id);
  const players = ((mps ?? []) as unknown as { player_id: string; team_id: string; odds: number; points_scored: number | null; players: { first_name: string; last_name: string; position: string | null } }[]).sort(
    (a, b) => (a.team_id === match.home_team_id ? 0 : 1) - (b.team_id === match.home_team_id ? 0 : 1) || a.odds - b.odds
  );
  const actual = match.home_score != null && match.away_score != null ? outcomeOf(match.home_score, match.away_score, CONFIG) : null;
  const label = (o: Outcome) => {
    if (o === "D") return "Nul";
    const r = bandRange(Number(o[1]), CONFIG);
    return `${o[0] === "H" ? home?.name : away?.name} ${r.max == null ? `${r.min}+` : `${r.min}–${r.max}`}`;
  };

  return (
    <div className="flex flex-col gap-8">
      <Link href={`/admin/competition/${match.competition_id}`} className="text-sm text-text-dim">
        ← Compétition
      </Link>
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h1 className="text-xl font-bold">
          {flagFor(home?.country_code)} {home?.name} – {away?.name} {flagFor(away?.country_code)}
        </h1>
        <p className="text-xs text-text-dim">
          {pickCount ?? 0} pronos · {ledgerCount ?? 0} lignes de points
        </p>
        <AdminForm action={updateMatch} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={match.id} />
          <MatchFields teams={teams} defaults={match} />
          <div className="sm:col-span-2">
            <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Enregistrer</SubmitButton>
          </div>
        </AdminForm>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">Cotes des issues</h2>
        <p className="text-sm text-text-dim">
          De 1 à 50 : un bon prono rapporte cote × {OUTCOME_MULTIPLIER}. Une case vide retire l&apos;issue du choix. Exemple pour un favori à domicile : 3, 4, 6, 9 · nul 40 · 6, 12, 25,
          45.
        </p>
        <AdminForm action={saveMatchOdds} successMessage="Cotes enregistrées ✓" className="flex flex-col gap-3">
          <input type="hidden" name="id" value={match.id} />
          <div className="flex flex-wrap gap-2">
            {outcomesFor(CONFIG).map((o) => (
              <label key={o} className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-1.5 text-xs ${o === actual ? "border-ice" : "border-border"} bg-card`}>
                {label(o)}
                <input name={`odds_${o}`} type="number" min={1} max={50} defaultValue={match.odds?.[o] ?? undefined} className={cell} />
              </label>
            ))}
          </div>
          <div>
            <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Enregistrer les cotes</SubmitButton>
          </div>
        </AdminForm>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold">Score et joueurs ({players.length})</h2>
          <AdminForm action={fillMatchPlayers} successMessage="Joueurs ajoutés ✓" className="ml-auto">
            <input type="hidden" name="match_id" value={match.id} />
            <SubmitButton className="rounded-lg border border-border px-3 py-1.5 text-sm">Ajouter les joueurs actifs des 2 équipes</SubmitButton>
          </AdminForm>
          <AdminForm action={recomputeMatch} successMessage="Points recalculés ✓">
            <input type="hidden" name="id" value={match.id} />
            <SubmitButton className="rounded-lg border border-border px-3 py-1.5 text-sm">Recalculer les points</SubmitButton>
          </AdminForm>
        </div>
        <p className="text-sm text-text-dim">
          Joueur du match : cote (1 à 20) × points marqués (essai 5, transformation 2, pénalité ou drop 3). Les points de tous les joueurs sont recalculés à chaque
          enregistrement.
        </p>
        <AdminForm action={saveMatchResult} successMessage="Score enregistré, points recalculés ✓" className="flex flex-col gap-3">
          <input type="hidden" name="id" value={match.id} />
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 text-sm">
            <span className="font-semibold">Score final</span>
            {home?.name}
            <input name="home_score" type="number" min={0} max={200} defaultValue={match.home_score ?? undefined} className={cell} />
            –
            <input name="away_score" type="number" min={0} max={200} defaultValue={match.away_score ?? undefined} className={cell} />
            {away?.name}
            {actual && <span className="ml-auto rounded-full bg-ice/15 px-3 py-1 text-xs text-ice">Issue : {label(actual)}</span>}
          </div>
          {players.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-card text-xs text-text-dim">
                  <tr>
                    <th className="px-2 py-2 text-left">Joueur</th>
                    <th className="px-2 py-2">Cote</th>
                    <th className="px-2 py-2">Points marqués</th>
                  </tr>
                </thead>
                <tbody>
                  {players.map((p) => (
                    <tr key={p.player_id} className="border-t border-border">
                      <td className="whitespace-nowrap px-2 py-1.5">
                        {flagFor(teamById.get(p.team_id)?.country_code)} {playerName(p.players)} <span className="text-xs text-text-dim">{p.players?.position}</span>
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <input name={`${p.player_id}__odds`} type="number" min={1} max={20} required defaultValue={p.odds} className={cell} />
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <input name={`${p.player_id}__points`} type="number" min={0} max={100} defaultValue={p.points_scored ?? undefined} className={cell} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div>
            <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Enregistrer et calculer les points</SubmitButton>
          </div>
        </AdminForm>
        {players.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-text-dim">Retirer un joueur du match</summary>
            <div className="mt-2 flex flex-wrap gap-2">
              {players.map((p) => (
                <AdminForm key={p.player_id} action={removeMatchPlayer} successMessage="Joueur retiré ✓">
                  <input type="hidden" name="match_id" value={match.id} />
                  <input type="hidden" name="player_id" value={p.player_id} />
                  <SubmitButton className="rounded-full border border-border px-3 py-1 text-xs">✕ {playerName(p.players)}</SubmitButton>
                </AdminForm>
              ))}
            </div>
          </details>
        )}
      </section>

      <details className="text-sm">
        <summary className="cursor-pointer text-red">Supprimer ce match</summary>
        <AdminForm action={deleteMatch} className="mt-2">
          <input type="hidden" name="id" value={match.id} />
          <SubmitButton className="rounded-lg border border-red px-3 py-1.5 text-sm text-red">Supprimer le match, ses pronos et ses points</SubmitButton>
        </AdminForm>
      </details>
    </div>
  );
}
