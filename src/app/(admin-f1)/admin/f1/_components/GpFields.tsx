import { toParisWallTime } from "@/lib/displayTimeZone";

const inputClass = "rounded border border-border bg-bg px-2 py-1.5 text-sm";

/** Champs d'un Grand Prix (création et réglages), heures de Paris. */
export function GpFields({
  defaults,
}: {
  defaults: { season?: number; round?: number; name?: string; country_code?: string | null; circuit?: string | null; quali_at?: string | null; sprint_at?: string | null; race_at?: string | null };
}) {
  const wall = (v: string | null | undefined) => (v ? toParisWallTime(new Date(v)) : undefined);
  return (
    <>
      <label className="flex flex-col gap-1 text-sm">
        Saison
        <input name="season" type="number" required defaultValue={defaults.season} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Manche
        <input name="round" type="number" min={1} max={30} required defaultValue={defaults.round} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Nom
        <input name="name" required placeholder="Grand Prix de Monaco" defaultValue={defaults.name} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Pays (code à 2 lettres, pour le drapeau)
        <input name="country_code" maxLength={2} placeholder="MC" defaultValue={defaults.country_code ?? undefined} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        Circuit
        <input name="circuit" placeholder="Circuit de Monaco" defaultValue={defaults.circuit ?? undefined} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Départ du sprint, heure de Paris (vide si pas de sprint)
        <input type="datetime-local" name="sprint_at" defaultValue={wall(defaults.sprint_at)} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Début des qualifications (fermeture du prono pole)
        <input type="datetime-local" name="quali_at" defaultValue={wall(defaults.quali_at)} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Départ de la course (fermeture du prono course)
        <input type="datetime-local" name="race_at" required defaultValue={wall(defaults.race_at)} className={inputClass} />
      </label>
    </>
  );
}
