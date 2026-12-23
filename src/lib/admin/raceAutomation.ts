import type { SupabaseClient } from "@supabase/supabase-js";
import { autoRecordIbuResults, importIbuStartList } from "./raceIbuSync";
import { RESULTS_GIVE_UP_MS, resultsCheck, startListCheck, type AutomationRace } from "./ibuAutoRules";

/**
 * Récupération automatique des listes de départ et des résultats IBU (demande de Guillaume du
 * 21/12/2026). Appelée toutes les 5 minutes par pg_cron (`/api/race-automation/cron`), elle
 * n'interroge biathlonworld.com que dans des créneaux calés sur l'heure de départ de chaque course :
 *
 * - **Liste de départ** (sprint, individuel, relais, mass start) : à partir de 18 h (heure de Paris)
 *   la veille de la course, à chaque passage tant que la liste officielle IBU n'est pas enregistrée ;
 *   puis un contrôle à H-2 (forfaits, relayeurs changés), qui ne réécrit la liste que si elle a changé.
 *   La poursuite reste tirée des résultats du sprint.
 * - **Résultats** : à partir de `RESULTS_DELAY_MIN` minutes après le départ, jusqu'à 5 h après, tant
 *   que la course n'est pas notée. Les points ne sont calculés qu'une fois le classement IBU
 *   « Final » (voir `autoRecordIbuResults`).
 */

/** Tâche planifiée : listes de départ puis résultats des courses dans leur créneau. */
export async function runRaceAutomation(admin: SupabaseClient, now: Date): Promise<string> {
  const from = new Date(now.getTime() - RESULTS_GIVE_UP_MS).toISOString();
  const to = new Date(now.getTime() + 2 * 24 * 3600 * 1000).toISOString();
  const { data, error } = await admin
    .from("races")
    .select("id, format, locks_at, status, stages!inner(location)")
    .neq("status", "finished")
    .gte("locks_at", from)
    .lte("locks_at", to)
    .order("locks_at");
  if (error) throw new Error(error.message);
  const races = (data ?? []) as unknown as (AutomationRace & { status: string; stages: { location: string } })[];
  if (races.length === 0) return "Automatisation IBU : aucune course dans les créneaux.";

  const ids = races.map((r) => r.id);
  const [{ data: athleteLists }, { data: nationLists }, { data: results }] = await Promise.all([
    admin.from("race_start_lists").select("race_id").eq("source", "ibu").in("race_id", ids),
    admin.from("race_start_nations").select("race_id").eq("source", "ibu").in("race_id", ids),
    admin.from("race_results").select("race_id").in("race_id", ids),
  ]);
  const withIbuList = new Set([...(athleteLists ?? []), ...(nationLists ?? [])].map((r) => r.race_id as string));
  const withResults = new Set((results ?? []).map((r) => r.race_id as string));

  // Vercel coupe la fonction à 60 s : on n'entame plus rien après 40 s, le passage suivant reprend.
  const deadline = Date.now() + 40_000;
  const report: string[] = [];
  // Résultats d'abord (les points), listes de départ ensuite.
  for (const race of races) {
    if (Date.now() > deadline) break;
    if (withResults.has(race.id) || !resultsCheck(race, now)) continue;
    const label = `${race.stages.location} ${race.format}`;
    try {
      const outcome = await autoRecordIbuResults(admin, race.id);
      if (outcome.status !== "waiting") report.push(`${label} : ${outcome.message}`);
    } catch (err) {
      report.push(`${label} : notation automatique en erreur (${err instanceof Error ? err.message : "erreur inconnue"})`);
    }
  }
  for (const race of races) {
    if (Date.now() > deadline) break;
    const mode = startListCheck(race, withIbuList.has(race.id), now);
    if (!mode) continue;
    const label = `${race.stages.location} ${race.format}`;
    const outcome = await importIbuStartList(admin, race.id, { onlyIfChanged: true });
    // Liste pas encore publiée : on réessaie au passage suivant, sans bruit dans le compte rendu.
    if (outcome.ok && outcome.changed !== false) report.push(`${label} : ${outcome.message}`);
    else if (!outcome.ok && mode === "recheck") report.push(`${label} : contrôle H-2 impossible (${outcome.message})`);
  }
  return report.length ? `Automatisation IBU : ${report.join(" ; ")}.` : "Automatisation IBU : rien de nouveau.";
}
