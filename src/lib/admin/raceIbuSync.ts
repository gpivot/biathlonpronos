import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath, revalidateTag } from "next/cache";
import { PUBLIC_DATA_TAG } from "../publicCache";
import { RELAY_FORMATS } from "../raceFormats";
import { NATION_NAMES } from "../nationFlags";
import { notifyGuestResults, notifyOffStartPicks, notifyRaceResults } from "../notifications/jobs";
import { fetchAll } from "./fetchAll";
import { fetchIbuResults, fetchIbuStartList, fetchIbuStartNations } from "./ibuResults";
import { parseResultsCsv } from "./resultsCsv";
import { defaultOddsFor, findSeasonAthlete, parsedRowsToEntries, sameStartList, titleCaseName, type IbuAthlete, type SeasonAthlete } from "./ibuAutoRules";
import { matchStartList, matchStartNations, saveStartList, saveStartNations, type MatchedStartList, type StartNationRow } from "./startListImport";
import { rescorePursuitAfterSprint, saveRaceResults, scoreRace, type ResultEntryInput } from "./raceResults";

export { DEFAULT_ODDS, DEFAULT_ODDS_BY_NATION, defaultOddsFor } from "./ibuAutoRules";

/**
 * Listes de départ et résultats IBU : enregistrement commun au back-office (boutons de la page
 * d'une course) et à la tâche planifiée (`raceAutomation.ts`, demande de Guillaume du 21/12/2026).
 */

/* ───────────── Cotes automatiques des biathlètes inconnus ───────────── */

/**
 * Crée les biathlètes IBU absents du jeu et donne une cote par défaut (`defaultOddsFor`) à ceux qui
 * n'en ont pas pour ce format. Les cotes existantes ne sont jamais modifiées. Renvoie une phrase
 * de compte rendu (vide si rien n'a changé).
 */
export async function ensureOddsForIbuAthletes(
  admin: SupabaseClient,
  race: { format: string; sex: string | null; seasonId: string },
  entries: IbuAthlete[]
): Promise<string> {
  if (!race.sex || entries.length === 0) return "";
  const athletes = (await fetchAll((from, to) =>
    admin
      .from("athletes")
      .select("id, first_name, last_name, nation_code, sex")
      .eq("season_id", race.seasonId)
      .eq("sex", race.sex!)
      .order("id")
      .range(from, to)
  )) as SeasonAthlete[];
  const withOdds = new Set(
    (
      (await fetchAll((from, to) =>
        admin
          .from("odds")
          .select("athlete_id")
          .eq("season_id", race.seasonId)
          .eq("format", race.format)
          .is("valid_until", null)
          .not("athlete_id", "is", null)
          .order("id")
          .range(from, to)
      )) as { athlete_id: string }[]
    ).map((o) => o.athlete_id)
  );

  const created: string[] = [];
  const oddsAdded: string[] = [];
  const newOdds: { athleteId: string; nation: string }[] = [];
  for (const entry of entries) {
    if (!entry.lastName || !/^[A-Z]{3}$/.test(entry.nation)) continue;
    const { athlete, ambiguous } = findSeasonAthlete(entry, athletes);
    if (ambiguous) continue;
    const label = `${titleCaseName(entry.firstName)} ${titleCaseName(entry.lastName)} (${entry.nation})`.trim();
    let target = athlete;
    if (!target) {
      await ensureNation(admin, entry.nation);
      const { data, error } = await admin
        .from("athletes")
        .insert({
          season_id: race.seasonId,
          first_name: titleCaseName(entry.firstName),
          last_name: titleCaseName(entry.lastName),
          nation_code: entry.nation,
          sex: race.sex,
        })
        .select("id, first_name, last_name, nation_code, sex")
        .single();
      if (error || !data) throw new Error(`création de ${label} impossible : ${error?.message ?? "erreur inconnue"}`);
      target = data as SeasonAthlete;
      athletes.push(target);
      created.push(label);
    } else if (!withOdds.has(target.id)) {
      oddsAdded.push(label);
    }
    if (!withOdds.has(target.id)) {
      withOdds.add(target.id);
      newOdds.push({ athleteId: target.id, nation: target.nation_code });
    }
  }
  if (newOdds.length > 0) {
    const { error } = await admin.from("odds").insert(
      newOdds.map((o) => ({ season_id: race.seasonId, format: race.format, value: defaultOddsFor(o.nation), athlete_id: o.athleteId }))
    );
    if (error) throw new Error(`cotes par défaut non enregistrées : ${error.message}`);
  }
  return [
    created.length ? ` Biathlète(s) ajouté(s) avec une cote par défaut : ${created.join(", ")}.` : "",
    oddsAdded.length ? ` Cote par défaut donnée à : ${oddsAdded.join(", ")}.` : "",
  ].join("");
}

async function ensureNation(admin: SupabaseClient, code: string): Promise<void> {
  const { data } = await admin.from("nations").select("code").eq("code", code).maybeSingle();
  if (data) return;
  const { error } = await admin.from("nations").insert({ code, name: NATION_NAMES[code] ?? code });
  if (error) throw new Error(`nation ${code} non créée : ${error.message}`);
}

/* ───────────── Listes de départ ───────────── */

export interface StartListImportState {
  ok: boolean;
  message: string;
  unmatched: string[];
  /** false : la liste IBU était déjà enregistrée à l'identique (rien n'a été réécrit). */
  changed?: boolean;
}

type Admin = SupabaseClient;

/** Prévient les joueurs dont un choix n'est pas dans la liste enregistrée (le pronostic n'est pas modifié). */
async function offStartNote(admin: Admin, raceId: string): Promise<string> {
  return notifyOffStartPicks(admin, raceId).catch((err) => ` Notification des choix hors liste impossible : ${err instanceof Error ? err.message : "erreur inconnue"}.`);
}

function revalidatePublic() {
  try {
    revalidatePath("/", "layout");
    revalidateTag(PUBLIC_DATA_TAG);
  } catch {
    // Hors d'une requête Next.js (tests) : rien à invalider.
  }
}

function sameRelayers(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
}

/**
 * Liste de départ officielle IBU (toutes les courses ; relais : les nations engagées) : enregistrée
 * directement, elle remplace la liste provisoire du général. Les biathlètes de la liste sans cote
 * pour ce format reçoivent une cote par défaut (`ensureOddsForIbuAthletes`). Avec `onlyIfChanged`
 * (tâche planifiée), une liste identique à celle déjà enregistrée n'est pas réécrite.
 */
export async function importIbuStartList(
  admin: Admin,
  raceId: string,
  options: { forcedIbuRaceId?: string; onlyIfChanged?: boolean } = {}
): Promise<StartListImportState> {
  const { forcedIbuRaceId, onlyIfChanged } = options;
  const { data: race } = await admin
    .from("races")
    .select("format, sex, locks_at, stages(season_id, location, starts_on, ends_on, seasons(label))")
    .eq("id", raceId)
    .single();
  if (!race) return { ok: false, message: "Course introuvable.", unmatched: [] };
  const stage = race.stages as any;

  try {
    if (RELAY_FORMATS.includes(race.format)) {
      const ibu = await fetchIbuStartNations({ seasonLabel: stage.seasons?.label ?? "", stage, race, forcedRaceId: forcedIbuRaceId });
      const { data: odds } = await admin
        .from("odds")
        .select("nation_code")
        .eq("season_id", stage.season_id)
        .eq("format", race.format)
        .is("valid_until", null);
      const matched = matchStartNations(ibu.nations, (odds ?? []).map((o: any) => o.nation_code).filter(Boolean));
      if (matched.rows.length === 0) {
        return { ok: false, message: `Aucune nation de la liste IBU (${ibu.nations.length}) n'a de cote pour ce relais : rien enregistré.`, unmatched: matched.unmatched };
      }
      if (onlyIfChanged) {
        const { data: saved } = await admin.from("race_start_nations").select("nation_code, start_position, source, relayers").eq("race_id", raceId);
        const savedRows = (saved ?? []) as { nation_code: string; start_position: number; source: string; relayers: unknown }[];
        const relayersOf = new Map(savedRows.map((s) => [s.nation_code, s.relayers]));
        if (
          sameStartList(
            savedRows.map((s) => ({ id: s.nation_code, position: s.start_position, source: s.source })),
            matched.rows.map((r: StartNationRow) => ({ id: r.nation, position: r.position }))
          ) &&
          matched.rows.every((r) => sameRelayers(relayersOf.get(r.nation), r.relayers))
        ) {
          return { ok: true, message: "Liste de départ IBU inchangée.", unmatched: matched.unmatched, changed: false };
        }
      }
      await saveStartNations(admin, raceId, matched.rows);
      revalidatePublic();
      const note = await offStartNote(admin, raceId);
      const withRelayers = matched.rows.filter((r) => r.relayers?.length).length;
      const relayersNote =
        withRelayers === 0
          ? " L'IBU n'a pas encore annoncé les relayeurs : récupère la liste à nouveau plus tard pour les afficher."
          : withRelayers < matched.rows.length
            ? ` Relayeurs connus pour ${withRelayers} nation(s) sur ${matched.rows.length}.`
            : "";
      return {
        ok: true,
        message: `Liste de départ IBU enregistrée : ${ibu.description} (${ibu.raceId}), ${matched.rows.length} nation(s) sur ${ibu.nations.length} avec leur cote.${relayersNote}${note}`,
        unmatched: matched.unmatched,
        changed: true,
      };
    }

    const ibu = await fetchIbuStartList({ seasonLabel: stage.seasons?.label ?? "", stage, race, forcedRaceId: forcedIbuRaceId });
    const oddsNote = await ensureOddsForIbuAthletes(
      admin,
      { format: race.format, sex: race.sex, seasonId: stage.season_id },
      ibu.entries.map((e) => ({ firstName: e.firstName, lastName: e.lastName, nation: e.nation }))
    );
    const odds = await fetchAll((from, to) =>
      admin
        .from("odds")
        .select("id, athlete_id, athletes(first_name, last_name, nation_code, sex)")
        .eq("season_id", stage.season_id)
        .eq("format", race.format)
        .is("valid_until", null)
        .order("id")
        .range(from, to)
    );
    const candidates = (odds as any[])
      .filter((o) => o.athlete_id && (!race.sex || o.athletes?.sex === race.sex))
      .map((o) => ({
        id: o.athlete_id as string,
        firstName: o.athletes?.first_name ?? "",
        lastName: o.athletes?.last_name ?? "",
        nationCode: o.athletes?.nation_code ?? "",
      }));
    const matched: MatchedStartList = matchStartList(ibu.entries, candidates);
    if (matched.rows.length === 0) {
      return { ok: false, message: `Aucun biathlète de la liste IBU (${ibu.entries.length}) n'a de cote pour ce format : rien enregistré.${oddsNote}`, unmatched: matched.unmatched };
    }
    if (onlyIfChanged) {
      const { data: saved } = await admin.from("race_start_lists").select("athlete_id, start_position, source").eq("race_id", raceId);
      if (
        sameStartList(
          ((saved ?? []) as { athlete_id: string; start_position: number; source: string }[]).map((s) => ({ id: s.athlete_id, position: s.start_position, source: s.source })),
          matched.rows.map((r) => ({ id: r.athleteId, position: r.position }))
        )
      ) {
        return { ok: true, message: `Liste de départ IBU inchangée.${oddsNote}`, unmatched: matched.unmatched, changed: false };
      }
    }
    await saveStartList(admin, raceId, matched.rows);
    revalidatePublic();
    const note = await offStartNote(admin, raceId);
    return {
      ok: true,
      message: `Liste de départ IBU enregistrée : ${ibu.description} (${ibu.raceId}), ${matched.rows.length} biathlète(s) sur ${ibu.entries.length} avec leur cote.${oddsNote}${note}`,
      unmatched: matched.unmatched,
      changed: true,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Erreur IBU inconnue.", unmatched: [] };
  }
}

/**
 * Après la saisie d'une course individuelle, tente de récupérer la liste de départ IBU de la mass
 * start suivante de l'étape (même sexe), si elle n'en a pas encore. Sans liste publiée, rien ne
 * change : la tâche planifiée et le bouton de la page de la mass start restent disponibles.
 */
export async function tryMassStartListAfter(admin: Admin, raceId: string): Promise<string> {
  const { data: race } = await admin.from("races").select("stage_id, sex, format, locks_at").eq("id", raceId).single();
  if (!race?.sex || race.format === "mass_start" || race.format.startsWith("relais_")) return "";
  const { data: massStart } = await admin
    .from("races")
    .select("id")
    .eq("stage_id", race.stage_id)
    .eq("format", "mass_start")
    .eq("sex", race.sex)
    .gt("locks_at", race.locks_at)
    .order("locks_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!massStart) return "";
  const { count } = await admin.from("race_start_lists").select("athlete_id", { count: "exact", head: true }).eq("race_id", massStart.id);
  if ((count ?? 0) > 0) return "";
  const outcome = await importIbuStartList(admin, massStart.id);
  return outcome.ok
    ? ` Mass start : ${outcome.message}`
    : " Mass start : liste de départ pas encore publiée par l'IBU, réessaie depuis la page de la mass start.";
}

/* ───────────── Résultats ───────────── */

/**
 * Enregistre les résultats d'une course et calcule les points (même chemin pour la saisie de
 * l'admin et la notation automatique) : séries, cotes poursuite, mass start suivante,
 * notifications des joueurs et des invités. Lève une erreur si l'enregistrement ou la notation
 * échoue ; les notifications, elles, n'empêchent jamais l'enregistrement.
 */
export async function recordRaceResults(admin: Admin, raceId: string, entries: ResultEntryInput[]): Promise<string> {
  try {
    await saveRaceResults(admin, raceId, entries);
    const summary = await scoreRace(admin, raceId);
    const pursuitRescored = await rescorePursuitAfterSprint(admin, raceId);
    const massStartNote = await tryMassStartListAfter(admin, raceId);
    // Les points sont enregistrés même si la notification échoue (Firebase pas branché…).
    const pushNote = await notifyRaceResults(admin, raceId).catch(
      (error) => ` Notification non envoyée : ${error instanceof Error ? error.message : "erreur inconnue"}.`
    );
    // Invités « e-mail seulement » : leur score les attend, e-mail avec code privé (migration 0045).
    const guestNote = await notifyGuestResults(admin, raceId).catch(
      (error) => ` E-mail des invités non envoyé : ${error instanceof Error ? error.message : "erreur inconnue"}.`
    );
    return (
      `Résultats enregistrés, ${summary.scoredPredictions} pronostic(s) noté(s), séries 10/10 recalculées.` +
      (pursuitRescored ? " Poursuite de l'étape renotée avec ses nouvelles cotes." : "") +
      massStartNote +
      pushNote +
      guestNote
    );
  } finally {
    // Notation peut-être faite en partie : le classement en cache est recalculé quand même.
    try {
      revalidatePath("/admin", "layout");
    } catch {
      // Hors d'une requête Next.js.
    }
    revalidatePublic();
  }
}

export interface AutoResultsOutcome {
  /** recorded : points calculés ; waiting : pas encore définitif ; failed : à saisir à la main. */
  status: "recorded" | "waiting" | "failed";
  message: string;
}

/**
 * Notation automatique (tâche planifiée) : lit le classement IBU, attend qu'il soit définitif
 * (statut « Final »), crée les biathlètes inconnus avec leur cote par défaut, puis enregistre et
 * calcule les points. Si une ligne ne peut pas être rattachée à un biathlète du jeu, rien n'est
 * enregistré : la course reste « résultats à saisir » dans l'admin.
 */
export async function autoRecordIbuResults(admin: Admin, raceId: string): Promise<AutoResultsOutcome> {
  const { data: race } = await admin
    .from("races")
    .select("format, sex, locks_at, stages(season_id, location, starts_on, ends_on, seasons(label))")
    .eq("id", raceId)
    .single();
  if (!race) return { status: "failed", message: "course introuvable" };
  const stage = race.stages as any;
  const mode = RELAY_FORMATS.includes(race.format) ? "nation" : "athlete";

  let ibu;
  try {
    ibu = await fetchIbuResults({ seasonLabel: stage.seasons?.label ?? "", stage, race, mode });
  } catch (err) {
    return { status: "waiting", message: err instanceof Error ? err.message : "IBU indisponible" };
  }
  if (!ibu.final) return { status: "waiting", message: `classement IBU pas encore définitif (${ibu.raceId})` };

  const oddsNote =
    mode === "athlete" ? await ensureOddsForIbuAthletes(admin, { format: race.format, sex: race.sex, seasonId: stage.season_id }, ibu.athletes) : "";

  const odds = await fetchAll((from, to) =>
    admin
      .from("odds")
      .select("id, athlete_id, nation_code, athletes(first_name, last_name, nation_code, sex)")
      .eq("season_id", stage.season_id)
      .eq("format", race.format)
      .is("valid_until", null)
      .order("id")
      .range(from, to)
  );
  const candidates =
    mode === "nation"
      ? [...new Set((odds as any[]).map((o) => o.nation_code as string | null).filter((c): c is string => !!c))].map((code) => ({
          id: code,
          nationCode: code,
          nationName: NATION_NAMES[code],
        }))
      : (odds as any[])
          .filter((o) => o.athlete_id && (!race.sex || o.athletes?.sex === race.sex))
          .map((o) => ({
            id: o.athlete_id as string,
            firstName: o.athletes?.first_name ?? "",
            lastName: o.athletes?.last_name ?? "",
            nationCode: o.athletes?.nation_code ?? "",
          }));
  const parsed = parseResultsCsv(ibu.csv, mode, candidates);
  // Relais : une nation sans cote n'est pas pronostiquable, son absence ne change aucun point.
  const blocking = mode === "athlete" ? parsed.warnings.filter((w) => /introuvable|ambigu|déjà classé/.test(w)) : [];
  if (parsed.matched === 0 || blocking.length > 0) {
    return {
      status: "failed",
      message: `résultats non enregistrés, à saisir à la main : ${parsed.matched === 0 ? "aucune ligne reconnue" : blocking.slice(0, 3).join(" ")}`,
    };
  }
  const message = await recordRaceResults(admin, raceId, parsedRowsToEntries(parsed.rows, mode, race.format));
  return { status: "recorded", message: `${ibu.description} : ${message}${oddsNote}${ibu.warnings.length ? ` ${ibu.warnings.join(" ")}` : ""}` };
}
