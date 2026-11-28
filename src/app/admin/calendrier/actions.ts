"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { PUBLIC_DATA_TAG } from "@/lib/publicCache";
import { redirect } from "next/navigation";
import { isSpecialRuleAllowed } from "../_components/labels";
import { createAdminClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { importCalendarCsv } from "@/lib/admin/calendarImport";
import { deleteStage, recomputeSeasonStreaks } from "@/lib/admin/raceResults";
import { stageCategoryFields, stageLabel } from "@/lib/stageCategory";
import type { CsvActionResult } from "../_components/CsvImportPanel";
import { adminFormAction } from "@/lib/admin/formAction";

export const createSeason = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const { error } = await createAdminClient().from("seasons").insert({
    label: String(formData.get("label")),
    starts_on: String(formData.get("starts_on")),
    ends_on: String(formData.get("ends_on")),
    status: "preparation",
  });
  if (error) throw new Error(error.message);

  revalidatePath("/admin");
});

/**
 * Jokers de fin de saison (01/11/2026) : à activer quand la dernière course est notée. Le
 * classement retire alors les résultats effacés par les jokers ; réversible (désactiver).
 */
export const setJokersApplied = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const { error } = await createAdminClient()
    .from("seasons")
    .update({ jokers_applied: formData.get("applied") === "1" })
    .eq("id", String(formData.get("season_id")));
  if (error) throw new Error(`${error.message} (migration 0030 appliquée ?)`);

  revalidatePath("/admin");
  revalidateTag(PUBLIC_DATA_TAG);
});

export const activateSeason = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const admin = createAdminClient();
  const seasonId = String(formData.get("season_id"));

  await admin.from("seasons").update({ status: "preparation" }).eq("status", "active");

  const { error } = await admin.from("seasons").update({ status: "active" }).eq("id", seasonId);
  if (error) throw new Error(error.message);

  revalidatePath("/admin", "layout");
});

export const createStage = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const { error } = await createAdminClient().from("stages").insert({
    season_id: String(formData.get("season_id")),
    location: String(formData.get("location")),
    country_code: String(formData.get("country_code")),
    starts_on: String(formData.get("starts_on")),
    ends_on: String(formData.get("ends_on")),
    ...stageCategoryFields(formData.get("coefficient")),
    label: stageLabel(formData.get("label")),
  });
  if (error) throw new Error(error.message);

  revalidatePath("/admin");
});

export const createRace = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const sex = String(formData.get("sex"));
  const specialRule = String(formData.get("special_rule"));
  const format = String(formData.get("format"));
  if (!isSpecialRuleAllowed(format, specialRule)) throw new Error("Brouillard : seulement sur un sprint ou une individuelle ; Fête nationale : seulement sur une course individuelle.");

  const admin = createAdminClient();
  const stageId = String(formData.get("stage_id"));
  if (specialRule !== "") {
    const { data: stage } = await admin.from("stages").select("coefficient").eq("id", stageId).single();
    if (stage?.coefficient === 2) throw new Error("Pas de course malus ni de Fête nationale sur les Mondiaux / JO (étape à coefficient 2).");
  }

  // L'input datetime-local ne porte pas de fuseau ; on le traite comme UTC
  // (cohérent avec supabase/seed.sql) pour éviter toute ambiguïté serveur.
  const locksAt = `${String(formData.get("locks_at"))}:00Z`;

  // relais_h/relais_f encodent déjà le sexe dans leur libellé ("Relais
  // Hommes"/"Relais Femmes") — le stocker en plus produirait un affichage
  // redondant ("Relais Femmes Femmes") pour aucun bénéfice fonctionnel.
  const isSexEncodedInFormat = format === "relais_h" || format === "relais_f";
  const isMixed = format === "relais_mixte" || format === "relais_mixte_simple";

  const { error } = await admin.from("races").insert({
    stage_id: stageId,
    format,
    sex: sex === "" || isSexEncodedInFormat || isMixed ? null : sex,
    locks_at: locksAt,
    special_rule: specialRule === "" ? null : specialRule,
    status: "upcoming",
  });
  if (error) throw new Error(error.message);

  revalidatePath("/admin");
});

export async function importCalendar(seasonId: string, csvText: string): Promise<CsvActionResult> {
  await requireAdmin();
  const summary = await importCalendarCsv(createAdminClient(), seasonId, csvText);
  revalidatePath("/admin", "layout");
  return {
    ok: true,
    message:
      `${summary.stagesCreated} étape(s) créée(s), ${summary.stagesUpdated} mise(s) à jour ; ` +
      `${summary.racesCreated} course(s) créée(s), ${summary.racesUpdated} mise(s) à jour.`,
    errors: [],
    warnings: summary.warnings,
  };
}

export const removeStage = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  await deleteStage(createAdminClient(), String(formData.get("stage_id")));
  revalidatePath("/admin", "layout");
});

/**
 * Supprime une saison et, par cascade en base, tout ce qui lui appartient : étapes, courses,
 * athlètes, cotes, pronostics, résultats, points, ligues, cartes, Pépites.
 */
export const removeSeason = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const { error } = await createAdminClient().from("seasons").delete().eq("id", String(formData.get("season_id")));
  if (error) throw new Error(error.message);
  revalidatePath("/admin", "layout");
});

/** Modifie les infos d'une étape (lieu, pays, dates, catégorie ×1 / ×2 / ×0), comme le crayon des courses. */
export const updateStage = adminFormAction(async (formData: FormData) => {
  await requireAdmin();
  const startsOn = String(formData.get("starts_on"));
  const endsOn = String(formData.get("ends_on"));
  if (endsOn < startsOn) throw new Error("La date de fin doit être après la date de début.");
  const stageId = String(formData.get("stage_id"));
  const category = stageCategoryFields(formData.get("coefficient"));
  const admin = createAdminClient();
  // Mondiaux / JO : pas de course spéciale (décision de Guillaume, 04/11/2026).
  if (category.coefficient === 2) {
    const { count } = await admin.from("races").select("id", { count: "exact", head: true }).eq("stage_id", stageId).not("special_rule", "is", null);
    if (count) throw new Error("Cette étape a des courses malus ou Fête nationale : retire-les avant de passer l'étape en Mondiaux / JO (coefficient 2).");
  }

  const { data: before } = await admin.from("stages").select("season_id, counts_in_standings").eq("id", stageId).single();
  const { error } = await admin
    .from("stages")
    .update({
      location: String(formData.get("location")).trim(),
      country_code: String(formData.get("country_code")),
      starts_on: startsOn,
      ends_on: endsOn,
      ...category,
      label: stageLabel(formData.get("label")),
      // Vide : règle normale (lundi qui précède l'étape, 17 h).
      predictions_open_on: String(formData.get("predictions_open_on") ?? "").trim() || null,
    })
    .eq("id", stageId);
  if (error) throw new Error(error.message);
  // Étape passée dans ou hors du classement : les points suivent en base (trigger, migration 0041),
  // les séries 10/10 sont recalculées ici.
  if (before && before.counts_in_standings !== category.counts_in_standings) {
    await recomputeSeasonStreaks(admin, before.season_id);
  }

  revalidatePath("/admin", "layout");
  revalidatePath("/", "layout");
  revalidateTag(PUBLIC_DATA_TAG);
  redirect("/admin");
});
