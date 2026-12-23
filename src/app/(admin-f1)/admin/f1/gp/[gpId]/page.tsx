import { notFound } from "next/navigation";
import { createAdminClient } from "@/f1/lib/supabase/server";
import { AdminForm, SubmitButton } from "@/app/(admin-biathlon)/admin/_components/AdminForm";
import { driverName, GP_COLUMNS, GP_DRIVER_COLUMNS, type GpDriverInfo, type GrandPrix } from "@/f1/lib/gp";
import { raceOddsByDriver, sprintOddsByDriver } from "@/f1/lib/gpLedger";
import { fillGpDrivers, recomputeGp, removeGpDriver, saveGpResults, updateGrandPrix } from "../../actions";
import { GpFields } from "../../_components/GpFields";

export const dynamic = "force-dynamic";

const cell = "w-14 rounded border border-border bg-bg px-1.5 py-1 text-center text-sm tabular-nums";

const COLUMNS = [
  { key: "quali_pos", label: "Qualifs", sprintOnly: false },
  { key: "sprint_grid_pos", label: "Grille sprint", sprintOnly: true },
  { key: "sprint_pos", label: "Arrivée sprint", sprintOnly: true },
  { key: "grid_pos", label: "Grille course", sprintOnly: false },
  { key: "race_pos", label: "Arrivée course", sprintOnly: false },
] as const;

/** Admin d'un Grand Prix : réglages, pilotes au départ, cotes et résultats (points recalculés à chaque enregistrement). */
export default async function F1AdminGpPage({ params }: { params: Promise<{ gpId: string }> }) {
  const { gpId } = await params;
  const admin = createAdminClient();
  const { data: gpRow } = await admin.from("grands_prix").select(`${GP_COLUMNS}, is_visible`).eq("id", gpId).maybeSingle();
  if (!gpRow) notFound();
  const gp = gpRow as GrandPrix & { is_visible: boolean };
  const [{ data: rows }, { count: pickCount }, { count: ledgerCount }] = await Promise.all([
    admin.from("gp_drivers").select(GP_DRIVER_COLUMNS).eq("gp_id", gpId),
    admin.from("predictions").select("user_id", { count: "exact", head: true }).eq("gp_id", gpId),
    admin.from("score_ledger").select("id", { count: "exact", head: true }).eq("gp_id", gpId),
  ]);
  const drivers = ((rows ?? []) as unknown as GpDriverInfo[]).sort(
    (a, b) => (a.race_pos ?? a.grid_pos ?? a.quali_pos ?? 99) - (b.race_pos ?? b.grid_pos ?? b.quali_pos ?? 99) || a.odds - b.odds
  );
  const raceOdds = raceOddsByDriver(drivers);
  const sprintOdds = sprintOddsByDriver(drivers);
  const hasSprint = !!gp.sprint_at;
  const columns = COLUMNS.filter((c) => hasSprint || !c.sprintOnly);

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h1 className="text-xl font-bold">
          {gp.season} · {gp.round}. {gp.name}
        </h1>
        <AdminForm action={updateGrandPrix} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={gp.id} />
          <GpFields defaults={gp} />
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="is_visible" defaultChecked={gp.is_visible} /> Visible des joueurs
          </label>
          <div className="sm:col-span-2">
            <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Enregistrer</SubmitButton>
          </div>
        </AdminForm>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-bold">Pilotes au départ ({drivers.length})</h2>
          <span className="text-xs text-text-dim">
            {pickCount ?? 0} pronos · {ledgerCount ?? 0} lignes de points
          </span>
          <AdminForm action={fillGpDrivers} successMessage="Pilotes ajoutés ✓" className="ml-auto">
            <input type="hidden" name="gp_id" value={gp.id} />
            <SubmitButton className="rounded-lg border border-border px-3 py-1.5 text-sm">Ajouter les pilotes actifs</SubmitButton>
          </AdminForm>
          <AdminForm action={recomputeGp} successMessage="Points recalculés ✓">
            <input type="hidden" name="gp_id" value={gp.id} />
            <SubmitButton className="rounded-lg border border-border px-3 py-1.5 text-sm">Recalculer les points</SubmitButton>
          </AdminForm>
        </div>
        <p className="text-sm text-text-dim">
          Saisis les places à la main, ou colle un classement (un pilote par ligne : code, numéro ou nom) dans la case sous chaque colonne : il
          remplace la colonne. Départ des stands : 99 dans la grille. Les points de tout le Grand Prix sont recalculés à chaque enregistrement.
        </p>

        {drivers.length > 0 && (
          <AdminForm action={saveGpResults} resetOnSuccess successMessage="Résultats enregistrés, points recalculés ✓" className="flex flex-col gap-3">
            <input type="hidden" name="gp_id" value={gp.id} />
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-card text-xs text-text-dim">
                  <tr>
                    <th className="px-2 py-2 text-left">Pilote</th>
                    <th className="px-2 py-2">Cote de base</th>
                    {columns.map((c) => (
                      <th key={c.key} className="px-2 py-2">
                        {c.label}
                      </th>
                    ))}
                    <th className="px-2 py-2">Statut course</th>
                    <th className="px-2 py-2">Cotes grille</th>
                  </tr>
                </thead>
                <tbody>
                  {drivers.map((d) => (
                    <tr key={d.driver_id} className="border-t border-border">
                      <td className="whitespace-nowrap px-2 py-1.5">
                        <span className="mr-2 inline-block h-3 w-1 rounded-full align-middle" style={{ background: d.teams?.color ?? "currentColor" }} />
                        {driverName(d.drivers)} <span className="text-xs text-text-dim">{d.drivers?.code}</span>
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <input name={`${d.driver_id}__odds`} type="number" min={1} max={50} required defaultValue={d.odds} className={cell} />
                      </td>
                      {columns.map((c) => (
                        <td key={c.key} className="px-2 py-1.5 text-center">
                          <input name={`${d.driver_id}__${c.key}`} type="number" min={1} max={99} defaultValue={d[c.key] ?? undefined} className={cell} />
                        </td>
                      ))}
                      <td className="px-2 py-1.5 text-center">
                        <select name={`${d.driver_id}__race_status`} defaultValue={d.race_status ?? ""} className="rounded border border-border bg-bg px-1 py-1 text-sm">
                          <option value="">—</option>
                          <option value="classified">Classé</option>
                          <option value="dnf">Abandon</option>
                          <option value="dsq">Disqualifié</option>
                          <option value="dns">Non partant</option>
                        </select>
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-center text-xs text-text-dim">
                        {hasSprint ? `sprint ${sprintOdds.get(d.driver_id)} · ` : ""}course {raceOdds.get(d.driver_id)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <details className="rounded-xl border border-border bg-card p-3">
              <summary className="cursor-pointer text-sm font-semibold">Coller un classement</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {columns.map((c) => (
                  <label key={c.key} className="flex flex-col gap-1 text-sm">
                    {c.label}
                    <textarea name={`paste_${c.key}`} rows={6} placeholder={"VER\nNOR\nLEC…"} className="rounded border border-border bg-bg px-2 py-1.5 font-mono text-xs" />
                  </label>
                ))}
              </div>
            </details>
            <div>
              <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Enregistrer et calculer les points</SubmitButton>
            </div>
          </AdminForm>
        )}

        {drivers.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-text-dim">Retirer un pilote du Grand Prix</summary>
            <ul className="mt-2 flex flex-wrap gap-2">
              {drivers.map((d) => (
                <li key={d.driver_id}>
                  <AdminForm action={removeGpDriver} successMessage="Pilote retiré ✓">
                    <input type="hidden" name="gp_id" value={gp.id} />
                    <input type="hidden" name="driver_id" value={d.driver_id} />
                    <SubmitButton className="rounded-full border border-border px-3 py-1 text-xs">✕ {driverName(d.drivers)}</SubmitButton>
                  </AdminForm>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}
