import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/rugby/lib/supabase/server";
import { AdminForm, SubmitButton } from "@/app/(admin-biathlon)/admin/_components/AdminForm";
import { toParisWallTime } from "@/lib/displayTimeZone";
import { flagFor } from "@/rugby/lib/match";
import { addCompetitionTeam, createMatch, removeCompetitionTeam, saveCompetitionTeams, updateCompetition } from "../../actions";
import { MatchFields } from "../../_components/MatchFields";

export const dynamic = "force-dynamic";

const input = "rounded border border-border bg-bg px-2 py-1.5 text-sm";

/** Admin d'une compétition : réglages, vainqueur final, équipes engagées et leurs cotes, matchs. */
export default async function RugbyAdminCompetitionPage({ params }: { params: Promise<{ competitionId: string }> }) {
  const { competitionId } = await params;
  const admin = createAdminClient();
  const { data: comp } = await admin.from("competitions").select("id, name, season, is_visible, winner_team_id").eq("id", competitionId).maybeSingle();
  if (!comp) notFound();
  const [{ data: allTeams }, { data: entries }, { data: matches }, { count: pickCount }] = await Promise.all([
    admin.from("teams").select("id, name, country_code").order("name"),
    admin.from("competition_teams").select("team_id, odds").eq("competition_id", competitionId),
    admin.from("matches").select("id, round, round_label, home_team_id, away_team_id, kickoff_at, home_score, away_score, perfect_score, odds").eq("competition_id", competitionId).order("kickoff_at"),
    admin.from("competition_predictions").select("user_id", { count: "exact", head: true }).eq("competition_id", competitionId),
  ]);
  const teams = new Map((allTeams ?? []).map((t) => [t.id, t]));
  const engaged = (entries ?? []).sort((a, b) => a.odds - b.odds);
  const engagedIds = new Set(engaged.map((e) => e.team_id));
  const engagedTeams = engaged.map((e) => teams.get(e.team_id)!).filter(Boolean);
  const lastRound = (matches ?? []).reduce((m, x) => Math.max(m, x.round), 0) || 1;

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h1 className="text-xl font-bold">
          {comp.season} · {comp.name}
        </h1>
        <AdminForm action={updateCompetition} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="id" value={comp.id} />
          <label className="flex flex-col gap-1 text-sm">
            Nom
            <input name="name" required defaultValue={comp.name} className={`${input} w-72`} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Saison
            <input name="season" type="number" required defaultValue={comp.season} className={`${input} w-24`} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Vainqueur final (à la fin du tournoi)
            <select name="winner_team_id" defaultValue={comp.winner_team_id ?? ""} className={input}>
              <option value="">Pas encore connu</option>
              {engagedTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_visible" defaultChecked={comp.is_visible} /> Visible des joueurs
          </label>
          <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Enregistrer</SubmitButton>
        </AdminForm>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">
          Équipes engagées ({engaged.length}) <span className="text-xs font-normal text-text-dim">· {pickCount ?? 0} pronos du tournoi</span>
        </h2>
        <p className="text-sm text-text-dim">Cote de tournoi de 1 (favori) à 50 : vainqueur = cote × 20, équipe favorite = cote × 10 par victoire.</p>
        {engaged.length > 0 && (
          <AdminForm action={saveCompetitionTeams} successMessage="Cotes enregistrées ✓" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="competition_id" value={comp.id} />
            {engaged.map((e) => (
              <label key={e.team_id} className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 text-sm">
                {flagFor(teams.get(e.team_id)?.country_code)} {teams.get(e.team_id)?.name}
                <input name={`odds__${e.team_id}`} type="number" min={1} max={50} required defaultValue={e.odds} className={`${input} w-16`} />
              </label>
            ))}
            <SubmitButton className="rounded-lg bg-ice px-3 py-1.5 text-sm font-semibold text-on-ice">Enregistrer les cotes</SubmitButton>
          </AdminForm>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <AdminForm action={addCompetitionTeam} resetOnSuccess successMessage="Équipe ajoutée ✓" className="flex items-center gap-2">
            <input type="hidden" name="competition_id" value={comp.id} />
            <select name="team_id" required defaultValue="" className={input}>
              <option value="" disabled>
                Ajouter une équipe…
              </option>
              {(allTeams ?? [])
                .filter((t) => !engagedIds.has(t.id))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
            <input name="odds" type="number" min={1} max={50} placeholder="cote" className={`${input} w-20`} />
            <SubmitButton className="rounded-lg border border-border px-3 py-1.5 text-sm">Ajouter</SubmitButton>
          </AdminForm>
          {engaged.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-text-dim">Retirer une équipe</summary>
              <div className="mt-2 flex flex-wrap gap-2">
                {engaged.map((e) => (
                  <AdminForm key={e.team_id} action={removeCompetitionTeam} successMessage="Équipe retirée ✓">
                    <input type="hidden" name="competition_id" value={comp.id} />
                    <input type="hidden" name="team_id" value={e.team_id} />
                    <SubmitButton className="rounded-full border border-border px-3 py-1 text-xs">✕ {teams.get(e.team_id)?.name}</SubmitButton>
                  </AdminForm>
                ))}
              </div>
            </details>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">Matchs ({(matches ?? []).length})</h2>
        {(matches ?? []).map((m) => {
          const nbOdds = Object.keys(m.odds ?? {}).length;
          return (
            <Link key={m.id} href={`/admin/match/${m.id}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-sm hover:border-ice">
              <span className="w-24 text-xs text-text-dim">{m.round_label || `Journée ${m.round}`}</span>
              <span className="flex-1 font-semibold">
                {flagFor(teams.get(m.home_team_id)?.country_code)} {teams.get(m.home_team_id)?.name}{" "}
                {m.home_score != null ? `${m.home_score} – ${m.away_score}` : "–"} {teams.get(m.away_team_id)?.name} {flagFor(teams.get(m.away_team_id)?.country_code)}
                {m.perfect_score && " ⭐"}
              </span>
              <span className="text-xs text-text-dim">{toParisWallTime(new Date(m.kickoff_at)).replace("T", " ")}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs ${nbOdds ? "bg-ice/15 text-ice" : "bg-bg text-red"}`}>{nbOdds ? `${nbOdds} cotes` : "cotes à saisir"}</span>
            </Link>
          );
        })}
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Nouveau match</h2>
        {engagedTeams.length < 2 ? (
          <p className="text-sm text-text-dim">Ajoute d&apos;abord au moins deux équipes engagées.</p>
        ) : (
          <AdminForm action={createMatch} successMessage="Match créé ✓" className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="competition_id" value={comp.id} />
            <MatchFields teams={engagedTeams} defaults={{ round: lastRound }} />
            <div className="sm:col-span-2">
              <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Créer le match</SubmitButton>
            </div>
          </AdminForm>
        )}
      </section>
    </div>
  );
}
