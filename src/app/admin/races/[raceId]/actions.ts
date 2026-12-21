"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { PUBLIC_DATA_TAG } from "@/lib/publicCache";
import { isSpecialRuleAllowed } from "../../_components/labels";
import { createAdminClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { fetchIbuResults } from "@/lib/admin/ibuResults";
import { saveStartList, saveStartNations } from "@/lib/admin/startListImport";
import { importIbuStartList, recordRaceResults, type StartListImportState } from "@/lib/admin/raceIbuSync";

export type { StartListImportState };
import { placeGeneralStartList, type OpeningRace } from "@/lib/admin/startListOpening";
import { notifyOffStartPicks } from "@/lib/notifications/jobs";
import { redirect } from "next/navigation";
import { deleteRace, rescorePursuitAfterSprint, resetRaceResults, type ResultEntryInput } from "@/lib/admin/raceResults";
import { adminFormAction } from "@/lib/admin/formAction";

export interface SubmitResultsState {
  status: "idle" | "success" | "error";
  message?: string;
}

export async function submitResults(
  raceId: string,
  entries: ResultEntryInput[]
): Promise<SubmitResultsState> {
  await requireAdmin();
  try {
    return { status: "success", message: await recordRaceResults(createAdminClient(), raceId, entries) };
  } catch (err) {
    return { status: "error", message: err instanceof Error ? err.message : "Erreur inconnue." };
  }
}

export interface IbuImportState {
  ok: boolean;
  message: string;
  csv?: string;
  warnings: string[];
}

/** Classement officiel IBU de la course, au format CSV, pour pré-remplir le formulaire (rien n'est enregistré). */
export async function loadIbuResults(raceId: string, forcedIbuRaceId?: string): Promise<IbuImportState> {
  try {
    return await loadIbuResultsUnsafe(raceId, forcedIbuRaceId);
  } catch (err) {
    // Jamais d'erreur levée : en production, Next.js n'en afficherait qu'un message anglais générique.
    return { ok: false, message: `Récupération IBU impossible : ${err instanceof Error ? err.message : "erreur inconnue"}`, warnings: [] };
  }
}

async function loadIbuResultsUnsafe(raceId: string, forcedIbuRaceId?: string): Promise<IbuImportState> {
  await requireAdmin();
  const admin = createAdminClient();

  const { data: race } = await admin
    .from("races")
    .select("format, sex, locks_at, stages(location, starts_on, ends_on, seasons(label))")
    .eq("id", raceId)
    .single();
  if (!race) return { ok: false, message: "Course introuvable.", warnings: [] };

  const stage = race.stages as any;
  try {
    const result = await fetchIbuResults({
      seasonLabel: stage.seasons?.label ?? "",
      stage,
      race,
      mode: ["relais_h", "relais_f", "relais_mixte", "relais_mixte_simple"].includes(race.format) ? "nation" : "athlete",
      forcedRaceId: forcedIbuRaceId,
    });
    return { ok: true, message: `Résultats IBU : ${result.description} (${result.raceId}).`, csv: result.csv, warnings: result.warnings };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Erreur IBU inconnue.", warnings: [] };
  }
}

/**
 * Liste de départ officielle IBU (toutes les courses ; relais : les nations engagées) : enregistrée
 * directement, elle remplace la liste provisoire du général. La course n'affiche ensuite que ces
 * biathlètes (ou nations), avec les cotes déjà validées. Ré-exécutable.
 */
export async function loadIbuStartList(raceId: string, forcedIbuRaceId?: string): Promise<StartListImportState> {
  try {
    await requireAdmin();
    return await importIbuStartList(createAdminClient(), raceId, { forcedIbuRaceId });
  } catch (err) {
    // Jamais d'erreur levée : en production, Next.js n'en afficherait qu'un message anglais générique.
    return { ok: false, message: `Liste de départ non récupérée : ${err instanceof Error ? err.message : "erreur inconnue"}`, unmatched: [] };
  }
}

export const clearStartList = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const admin = createAdminClient();
  const raceId = String(formData.get("race_id"));
  await saveStartList(admin, raceId, []);
  await saveStartNations(admin, raceId, []);
  revalidatePath("/admin", "layout");
});

/**
 * Sprint, individuel, relais : (re)place la liste provisoire du lundi 17 h, d'après le classement
 * général IBU (60 premiers, ou nations du général du relais). Remplace la liste enregistrée, même
 * officielle. La tâche planifiée le fait toute seule à l'ouverture ; ce bouton sert à la refaire.
 */
export async function loadGeneralStartList(raceId: string): Promise<StartListImportState> {
  try {
    return await loadGeneralStartListUnsafe(raceId);
  } catch (err) {
    return { ok: false, message: `Liste provisoire non enregistrée : ${err instanceof Error ? err.message : "erreur inconnue"}`, unmatched: [] };
  }
}

async function loadGeneralStartListUnsafe(raceId: string): Promise<StartListImportState> {
  await requireAdmin();
  const admin = createAdminClient();
  const { data: race } = await admin
    .from("races")
    .select("id, format, sex, locks_at, stages!inner(season_id, starts_on, location)")
    .eq("id", raceId)
    .single();
  if (!race) return { ok: false, message: "Course introuvable.", unmatched: [] };
  try {
    const report = await placeGeneralStartList(admin, race as unknown as OpeningRace);
    revalidatePath("/", "layout");
    revalidateTag(PUBLIC_DATA_TAG);
    const note = await notifyOffStartPicks(admin, raceId).catch((err) => ` Notification des choix hors liste impossible : ${err instanceof Error ? err.message : "erreur inconnue"}.`);
    return { ok: true, message: `Liste provisoire enregistrée : ${report}.${note}`, unmatched: [] };
  } catch (err) {
    return { ok: false, message: `Liste provisoire non enregistrée : ${err instanceof Error ? err.message : "erreur IBU inconnue"}.`, unmatched: [] };
  }
}

/** Modifie format, sexe, heure de départ (UTC) et course spéciale. */
export const updateRace = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const raceId = String(formData.get("race_id"));
  const format = String(formData.get("format"));
  const sex = String(formData.get("sex"));
  const specialRule = String(formData.get("special_rule"));
  if (!isSpecialRuleAllowed(format, specialRule)) throw new Error("Brouillard : seulement sur un sprint ou une individuelle ; Fête nationale : seulement sur une course individuelle.");
  const admin = createAdminClient();
  if (specialRule !== "") {
    const { data: race } = await admin.from("races").select("stages(coefficient)").eq("id", raceId).single();
    if ((race?.stages as unknown as { coefficient: number } | null)?.coefficient === 2) throw new Error("Pas de course malus ni de Fête nationale sur les Mondiaux / JO (étape à coefficient 2).");
  }
  // relais_h/f portent le sexe dans le format, les relais mixtes n'en ont pas.
  const sexless = format.startsWith("relais_");

  const { error } = await admin
    .from("races")
    .update({
      format,
      sex: sex === "" || sexless ? null : sex,
      locks_at: `${String(formData.get("locks_at"))}:00Z`,
      special_rule: specialRule === "" ? null : specialRule,
    })
    .eq("id", raceId);
  if (error) throw new Error(error.message);

  revalidatePath("/admin", "layout");
});

/** « L'avis de BiathlonPronos » de la course ; un texte vide masque la rubrique sur la page course. */
export const updateRaceOpinion = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const raceId = String(formData.get("race_id"));
  const opinion = String(formData.get("opinion") ?? "").trim();

  const { error } = await createAdminClient()
    .from("races")
    .update({ opinion: opinion === "" ? null : opinion })
    .eq("id", raceId);
  if (error) throw new Error(error.message);

  revalidatePath("/admin", "layout");
  revalidatePath("/", "layout");
  revalidateTag(PUBLIC_DATA_TAG);
});

export const resetResults = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const raceId = String(formData.get("race_id"));
  const admin = createAdminClient();
  await resetRaceResults(admin, raceId);
  await rescorePursuitAfterSprint(admin, raceId);
  revalidatePath("/admin", "layout");
});

export const removeRace = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  await deleteRace(createAdminClient(), String(formData.get("race_id")));
  revalidatePath("/admin", "layout");
  if (formData.get("redirect") === "1") redirect("/admin");
});
