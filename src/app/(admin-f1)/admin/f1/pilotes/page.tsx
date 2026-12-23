import { createAdminClient } from "@/f1/lib/supabase/server";
import { AdminForm, SubmitButton } from "@/app/(admin-biathlon)/admin/_components/AdminForm";
import { importDrivers, saveDriver, saveTeam } from "../actions";

export const dynamic = "force-dynamic";

const input = "rounded border border-border bg-bg px-2 py-1 text-sm";

/**
 * Admin F1Pronos : écuries et pilotes, avec la cote de base de chaque pilote (de 1 à 50). La cote est
 * recopiée dans chaque Grand Prix au moment où ses pilotes sont ajoutés.
 */
export default async function F1AdminDriversPage() {
  const admin = createAdminClient();
  const [{ data: teams }, { data: drivers }] = await Promise.all([
    admin.from("teams").select("id, name, color").order("name"),
    admin.from("drivers").select("id, first_name, last_name, code, number, nation_code, team_id, odds, active").order("active", { ascending: false }).order("odds"),
  ]);

  const driverFields = (d?: NonNullable<typeof drivers>[number]) => (
    <>
      {d && <input type="hidden" name="id" value={d.id} />}
      <input name="first_name" required placeholder="Prénom" defaultValue={d?.first_name} className={`${input} w-28`} />
      <input name="last_name" required placeholder="Nom" defaultValue={d?.last_name} className={`${input} w-32`} />
      <input name="code" placeholder="VER" maxLength={3} defaultValue={d?.code ?? undefined} className={`${input} w-16 uppercase`} />
      <input name="number" type="number" min={0} max={99} placeholder="N°" defaultValue={d?.number ?? undefined} className={`${input} w-16`} />
      <input name="nation_code" placeholder="NED" maxLength={3} defaultValue={d?.nation_code ?? undefined} className={`${input} w-16 uppercase`} />
      <select name="team_id" defaultValue={d?.team_id ?? ""} className={`${input} w-40`}>
        <option value="">Sans écurie</option>
        {(teams ?? []).map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      <label className="flex items-center gap-1 text-xs text-text-dim">
        cote
        <input name="odds" type="number" min={1} max={50} required defaultValue={d?.odds ?? 30} className={`${input} w-16`} />
      </label>
      <label className="flex items-center gap-1 text-xs text-text-dim">
        <input type="checkbox" name="active" defaultChecked={d ? d.active : true} /> actif
      </label>
    </>
  );

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h1 className="text-xl font-bold">Pilotes ({(drivers ?? []).filter((d) => d.active).length} actifs)</h1>
        <p className="text-sm text-text-dim">
          Cote de base : 1 pour le grand favori, 50 pour le fond de grille. À revoir après chaque Grand Prix ; un Grand Prix garde les cotes
          recopiées à l&apos;ajout de ses pilotes (modifiables dans son tableau des résultats).
        </p>
        {(drivers ?? []).map((d) => (
          <AdminForm key={d.id} action={saveDriver} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2">
            {driverFields(d)}
            <SubmitButton className="ml-auto rounded-lg bg-ice px-3 py-1 text-xs font-semibold text-on-ice">Enregistrer</SubmitButton>
          </AdminForm>
        ))}
        <AdminForm action={saveDriver} resetOnSuccess successMessage="Pilote ajouté ✓" className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-border p-2">
          {driverFields()}
          <SubmitButton className="ml-auto rounded-lg bg-ice px-3 py-1 text-xs font-semibold text-on-ice">Ajouter</SubmitButton>
        </AdminForm>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Importer des pilotes (CSV)</h2>
        <p className="text-sm text-text-dim">
          Une ligne par pilote : Prénom ; Nom ; Code ; Numéro ; Nation ; Écurie ; Cote. Les écuries manquantes sont créées, un pilote déjà
          connu (même prénom et nom) est mis à jour.
        </p>
        <AdminForm action={importDrivers} successMessage="Pilotes importés ✓" className="flex flex-col gap-2">
          <textarea name="csv" rows={8} placeholder={"Max;Verstappen;VER;1;NED;Red Bull Racing;2\nLando;Norris;NOR;4;GBR;McLaren;2"} className="rounded border border-border bg-bg px-2 py-1.5 font-mono text-xs" />
          <div>
            <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Importer</SubmitButton>
          </div>
        </AdminForm>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">Écuries</h2>
        {(teams ?? []).map((t) => (
          <AdminForm key={t.id} action={saveTeam} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2">
            <input type="hidden" name="id" value={t.id} />
            <input name="name" required defaultValue={t.name} className={`${input} w-56`} />
            <input name="color" type="color" defaultValue={t.color ?? "#888888"} className="h-8 w-12 rounded border border-border bg-bg" />
            <SubmitButton className="ml-auto rounded-lg bg-ice px-3 py-1 text-xs font-semibold text-on-ice">Enregistrer</SubmitButton>
          </AdminForm>
        ))}
        <AdminForm action={saveTeam} resetOnSuccess successMessage="Écurie ajoutée ✓" className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-border p-2">
          <input name="name" required placeholder="Nouvelle écurie" className={`${input} w-56`} />
          <input name="color" type="color" defaultValue="#888888" className="h-8 w-12 rounded border border-border bg-bg" />
          <SubmitButton className="ml-auto rounded-lg bg-ice px-3 py-1 text-xs font-semibold text-on-ice">Ajouter</SubmitButton>
        </AdminForm>
      </section>
    </div>
  );
}
