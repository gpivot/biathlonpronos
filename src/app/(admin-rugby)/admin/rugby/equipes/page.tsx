import { createAdminClient } from "@/rugby/lib/supabase/server";
import { AdminForm, SubmitButton } from "@/app/(admin-biathlon)/admin/_components/AdminForm";
import { flagFor } from "@/rugby/lib/match";
import { importPlayers, savePlayer, saveTeam } from "../actions";

export const dynamic = "force-dynamic";

const input = "rounded border border-border bg-bg px-2 py-1 text-sm";

/** Admin RugbyPronos : équipes nationales et joueurs, avec la cote par défaut de chaque joueur (1 à 20). */
export default async function RugbyAdminTeamsPage() {
  const admin = createAdminClient();
  const [{ data: teams }, { data: players }] = await Promise.all([
    admin.from("teams").select("id, name, country_code, short_name, color").order("name"),
    admin.from("players").select("id, team_id, first_name, last_name, position, odds, active").order("active", { ascending: false }).order("odds"),
  ]);

  const playerFields = (teamId: string, p?: NonNullable<typeof players>[number]) => (
    <>
      {p && <input type="hidden" name="id" value={p.id} />}
      <input type="hidden" name="team_id" value={teamId} />
      <input name="first_name" required placeholder="Prénom" defaultValue={p?.first_name} className={`${input} w-28`} />
      <input name="last_name" required placeholder="Nom" defaultValue={p?.last_name} className={`${input} w-32`} />
      <input name="position" placeholder="Poste" defaultValue={p?.position ?? undefined} className={`${input} w-32`} />
      <label className="flex items-center gap-1 text-xs text-text-dim">
        cote
        <input name="odds" type="number" min={1} max={20} required defaultValue={p?.odds ?? 10} className={`${input} w-14`} />
      </label>
      <label className="flex items-center gap-1 text-xs text-text-dim">
        <input type="checkbox" name="active" defaultChecked={p ? p.active : true} /> actif
      </label>
    </>
  );

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h1 className="text-xl font-bold">Importer des joueurs (CSV)</h1>
        <p className="text-sm text-text-dim">
          Une ligne par joueur : Équipe ; Prénom ; Nom ; Poste ; Cote (1 = buteur vedette, 20 = pilier). Les équipes manquantes sont créées, un joueur déjà connu
          (même équipe, prénom et nom) est mis à jour.
        </p>
        <AdminForm action={importPlayers} successMessage="Joueurs importés ✓" className="flex flex-col gap-2">
          <textarea name="csv" rows={6} placeholder={"France;Antoine;Dupont;Demi de mêlée;4\nFrance;Thomas;Ramos;Arrière;2"} className="rounded border border-border bg-bg px-2 py-1.5 font-mono text-xs" />
          <div>
            <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Importer</SubmitButton>
          </div>
        </AdminForm>
      </section>

      {(teams ?? []).map((t) => {
        const list = (players ?? []).filter((p) => p.team_id === t.id);
        return (
          <section key={t.id} className="flex flex-col gap-2">
            <AdminForm action={saveTeam} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={t.id} />
              <span className="text-2xl">{flagFor(t.country_code)}</span>
              <input name="name" required defaultValue={t.name} className={`${input} w-44 font-bold`} />
              <input name="country_code" placeholder="FR ou GB-ENG" defaultValue={t.country_code ?? undefined} className={`${input} w-28 uppercase`} />
              <input name="short_name" placeholder="FRA" maxLength={3} defaultValue={t.short_name ?? undefined} className={`${input} w-16 uppercase`} />
              <input name="color" type="color" defaultValue={t.color ?? "#2e7d32"} className="h-8 w-12 rounded border border-border bg-bg" />
              <SubmitButton className="rounded-lg border border-border px-3 py-1 text-xs">Enregistrer l&apos;équipe</SubmitButton>
              <span className="text-xs text-text-dim">{list.filter((p) => p.active).length} joueurs actifs</span>
            </AdminForm>
            <details>
              <summary className="cursor-pointer text-sm text-text-dim">Joueurs</summary>
              <div className="mt-2 flex flex-col gap-2">
                {list.map((p) => (
                  <AdminForm key={p.id} action={savePlayer} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2">
                    {playerFields(t.id, p)}
                    <SubmitButton className="ml-auto rounded-lg bg-ice px-3 py-1 text-xs font-semibold text-on-ice">Enregistrer</SubmitButton>
                  </AdminForm>
                ))}
                <AdminForm action={savePlayer} resetOnSuccess successMessage="Joueur ajouté ✓" className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-border p-2">
                  {playerFields(t.id)}
                  <SubmitButton className="ml-auto rounded-lg bg-ice px-3 py-1 text-xs font-semibold text-on-ice">Ajouter</SubmitButton>
                </AdminForm>
              </div>
            </details>
          </section>
        );
      })}

      <section className="flex flex-col gap-2 rounded-xl border border-dashed border-border p-4">
        <h2 className="font-semibold">Nouvelle équipe</h2>
        <AdminForm action={saveTeam} resetOnSuccess successMessage="Équipe ajoutée ✓" className="flex flex-wrap items-center gap-2">
          <input name="name" required placeholder="France" className={`${input} w-44`} />
          <input name="country_code" placeholder="FR ou GB-ENG" className={`${input} w-28 uppercase`} />
          <input name="short_name" placeholder="FRA" maxLength={3} className={`${input} w-16 uppercase`} />
          <input name="color" type="color" defaultValue="#2e7d32" className="h-8 w-12 rounded border border-border bg-bg" />
          <SubmitButton className="rounded-lg bg-ice px-3 py-1 text-xs font-semibold text-on-ice">Ajouter</SubmitButton>
        </AdminForm>
      </section>
    </div>
  );
}
