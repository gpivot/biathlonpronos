import { toParisWallTime } from "@/lib/displayTimeZone";

const input = "rounded border border-border bg-bg px-2 py-1.5 text-sm";

/** Champs d'un match (création et réglages), heure de Paris. */
export function MatchFields({
  teams,
  defaults,
}: {
  teams: { id: string; name: string }[];
  defaults: { round?: number; round_label?: string | null; home_team_id?: string; away_team_id?: string; kickoff_at?: string; venue?: string | null; perfect_score?: boolean };
}) {
  const teamSelect = (name: string, value: string | undefined) => (
    <select name={name} required defaultValue={value ?? ""} className={input}>
      <option value="" disabled>
        Choisir…
      </option>
      {teams.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  );
  return (
    <>
      <label className="flex flex-col gap-1 text-sm">
        Journée
        <input name="round" type="number" min={1} max={30} required defaultValue={defaults.round} className={input} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Libellé (facultatif : « Quart de finale »…)
        <input name="round_label" defaultValue={defaults.round_label ?? undefined} className={input} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Équipe à domicile
        {teamSelect("home_team_id", defaults.home_team_id)}
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Équipe à l&apos;extérieur
        {teamSelect("away_team_id", defaults.away_team_id)}
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Coup d&apos;envoi (heure de Paris, fermeture des pronos)
        <input type="datetime-local" name="kickoff_at" required defaultValue={defaults.kickoff_at ? toParisWallTime(new Date(defaults.kickoff_at)) : undefined} className={input} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Stade
        <input name="venue" placeholder="Stade de France" defaultValue={defaults.venue ?? undefined} className={input} />
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="perfect_score" defaultChecked={defaults.perfect_score} /> Match « score parfait » (les joueurs devinent le total du vainqueur)
      </label>
    </>
  );
}
