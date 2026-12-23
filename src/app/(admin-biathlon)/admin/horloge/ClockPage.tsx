import { getClock } from "@/lib/clock";
import { ClockForm, type ClockRaceOption } from "./ClockForm";

/**
 * Page « Horloge simulée » d'un sport : mêmes réglages partout, avec les courses, matchs ou tours de
 * ce sport comme repères. L'heure choisie est celle de l'admin (profiles.simulated_clock_offset_ms),
 * donc la même dans tous les sports.
 */
export async function ClockPage({
  events,
  eventLabel,
  children,
}: {
  events: ClockRaceOption[];
  /** Ex. « du départ d'une course ». */
  eventLabel: string;
  children?: React.ReactNode;
}) {
  const { now, simulated } = await getClock();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-bold">Horloge simulée</h1>

      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm leading-relaxed text-text-dim">
        <p>
          Fait comme si on était à une autre date et heure, pour voir l&apos;app telle qu&apos;elle sera à ce moment-là
          (pronos ouverts ou verrouillés, « En ce moment », « Prochainement », statut des épreuves). La pendule
          continue d&apos;avancer à partir de l&apos;instant choisi.
        </p>
        <p>
          La simulation ne vaut <strong className="text-frost">que pour toi</strong> : les autres joueurs restent sur
          l&apos;heure réelle. Elle s&apos;applique à <strong className="text-frost">tous les sports</strong> à la fois. La base suit aussi ton horloge, tu peux donc enregistrer des pronos sur des épreuves
          passées (par exemple sur la saison dernière) tant que l&apos;heure simulée est avant leur départ.
        </p>
        <p>
          Attention : ce sont de vrais enregistrements. Les pronos saisis restent dans ton compte et les résultats
          saisis dans le back-office donnent des points à tout le monde. À réserver aux tests avant le lancement, ou à
          nettoyer ensuite. Pense à revenir à l&apos;heure réelle à la fin.
        </p>
      </div>

      <ClockForm simulated={simulated} nowIso={now.toISOString()} races={events} eventLabel={eventLabel} />
      {children}
    </div>
  );
}
