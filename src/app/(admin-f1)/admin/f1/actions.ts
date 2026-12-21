"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminFormAction } from "@/lib/admin/formAction";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { fromParisWallTime } from "@/lib/displayTimeZone";
import { createAdminClient } from "@/f1/lib/supabase/server";
import { scoreGrandPrix } from "@/f1/lib/admin/scoreGp";
import { parseDriversCsv, parseOrder, type DriverRef } from "@/f1/lib/admin/results";
import type { RaceStatus } from "@/f1/lib/scoring/rules";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function wallTime(formData: FormData, key: string): string | null {
  const v = text(formData, key);
  return v ? fromParisWallTime(v).toISOString() : null;
}

function int(formData: FormData, key: string): number | null {
  const v = text(formData, key);
  if (!v) return null;
  const n = Number(v);
  if (!Number.isInteger(n)) throw new Error(`Valeur non entière : ${v}`);
  return n;
}

function gpFields(formData: FormData) {
  const season = int(formData, "season");
  const round = int(formData, "round");
  const name = text(formData, "name");
  const raceAt = wallTime(formData, "race_at");
  if (!season || !round || !name || !raceAt) throw new Error("Saison, manche, nom et départ de la course obligatoires.");
  return {
    season,
    round,
    name,
    country_code: text(formData, "country_code").toUpperCase() || null,
    circuit: text(formData, "circuit") || null,
    quali_at: wallTime(formData, "quali_at"),
    sprint_at: wallTime(formData, "sprint_at"),
    race_at: raceAt,
  };
}

export const createGrandPrix = adminFormAction(async (formData) => {
  await requireAdmin();
  const { data, error } = await createAdminClient()
    .from("grands_prix")
    .insert({ ...gpFields(formData), is_visible: false })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  redirect(`/admin/gp/${data.id}`);
});

export const updateGrandPrix = adminFormAction(async (formData) => {
  await requireAdmin();
  const { error } = await createAdminClient()
    .from("grands_prix")
    .update({ ...gpFields(formData), is_visible: formData.get("is_visible") === "on" })
    .eq("id", text(formData, "id"));
  if (error) throw new Error(error.message);
  revalidatePath("/admin/f1", "layout");
});

/**
 * Pilotes au départ : ajoute tous les pilotes actifs absents, avec leur écurie et leur cote de base
 * du moment. Les pilotes déjà inscrits gardent leur cote (modifiable dans le tableau des résultats).
 */
export const fillGpDrivers = adminFormAction(async (formData) => {
  await requireAdmin();
  const gpId = text(formData, "gp_id");
  const admin = createAdminClient();
  const [{ data: drivers, error }, { data: existing }] = await Promise.all([
    admin.from("drivers").select("id, team_id, odds").eq("active", true),
    admin.from("gp_drivers").select("driver_id").eq("gp_id", gpId),
  ]);
  if (error) throw new Error(error.message);
  const have = new Set((existing ?? []).map((e) => e.driver_id));
  const rows = (drivers ?? []).filter((d) => !have.has(d.id)).map((d) => ({ gp_id: gpId, driver_id: d.id, team_id: d.team_id, odds: d.odds }));
  if (rows.length > 0) {
    const { error: insertError } = await admin.from("gp_drivers").insert(rows);
    if (insertError) throw new Error(insertError.message);
  }
  revalidatePath("/admin/f1", "layout");
});

export const removeGpDriver = adminFormAction(async (formData) => {
  await requireAdmin();
  const gpId = text(formData, "gp_id");
  const admin = createAdminClient();
  const { error } = await admin.from("gp_drivers").delete().eq("gp_id", gpId).eq("driver_id", text(formData, "driver_id"));
  if (error) throw new Error(error.message);
  await scoreGrandPrix(admin, gpId);
  revalidatePath("/admin/f1", "layout");
});

const COLUMNS = ["quali_pos", "sprint_grid_pos", "sprint_pos", "grid_pos", "race_pos"] as const;
const STATUSES: RaceStatus[] = ["classified", "dnf", "dsq", "dns"];

/**
 * Résultats d'un Grand Prix : cotes, qualifications, grille et arrivée du sprint, grille et arrivée
 * de la course, statut de fin de course. Un classement collé (un pilote par ligne) remplace la
 * colonne correspondante. Les points de tout le Grand Prix sont ensuite recalculés.
 */
export const saveGpResults = adminFormAction(async (formData) => {
  await requireAdmin();
  const gpId = text(formData, "gp_id");
  const admin = createAdminClient();
  const { data: entries, error } = await admin
    .from("gp_drivers")
    .select("driver_id, drivers(id, first_name, last_name, code, number)")
    .eq("gp_id", gpId);
  if (error) throw new Error(error.message);
  const refs = (entries ?? []).map((e: any) => e.drivers as DriverRef).filter(Boolean);

  const pasted = new Map<(typeof COLUMNS)[number], Map<string, number>>();
  for (const col of COLUMNS) {
    const pasteText = text(formData, `paste_${col}`);
    if (!pasteText) continue;
    const { positions, unknown } = parseOrder(pasteText, refs);
    if (unknown.length > 0) throw new Error(`Pilotes non reconnus ou en double (${col}) : ${unknown.join(", ")}`);
    pasted.set(col, positions);
  }

  const rows = refs.map((d) => {
    const odds = int(formData, `${d.id}__odds`);
    if (odds == null || odds < 1 || odds > 50) throw new Error(`Cote entre 1 et 50 pour ${d.first_name} ${d.last_name}.`);
    const row: Record<string, unknown> = { gp_id: gpId, driver_id: d.id, odds };
    for (const col of COLUMNS) {
      const fromPaste = pasted.get(col);
      row[col] = fromPaste ? (fromPaste.get(d.id) ?? null) : int(formData, `${d.id}__${col}`);
    }
    const status = text(formData, `${d.id}__race_status`) as RaceStatus;
    row.race_status = STATUSES.includes(status) ? status : null;
    // Abandon ou disqualification sans place saisie : statut seul (aucun point).
    return row;
  });
  for (const r of rows) {
    const { error: updateError } = await admin.from("gp_drivers").update(r).eq("gp_id", gpId).eq("driver_id", r.driver_id as string);
    if (updateError) throw new Error(updateError.message);
  }
  await scoreGrandPrix(admin, gpId);
  revalidatePath("/admin/f1", "layout");
});

export const recomputeGp = adminFormAction(async (formData) => {
  await requireAdmin();
  await scoreGrandPrix(createAdminClient(), text(formData, "gp_id"));
});

// ---------------------------------------------------------------------------------------------
// Écuries et pilotes
// ---------------------------------------------------------------------------------------------

export const saveTeam = adminFormAction(async (formData) => {
  await requireAdmin();
  const id = text(formData, "id");
  const color = text(formData, "color");
  const row = { name: text(formData, "name"), color: /^#[0-9a-fA-F]{6}$/.test(color) ? color : null };
  if (!row.name) throw new Error("Nom de l'écurie obligatoire.");
  const admin = createAdminClient();
  const { error } = id ? await admin.from("teams").update(row).eq("id", id) : await admin.from("teams").insert(row);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/f1", "layout");
});

export const saveDriver = adminFormAction(async (formData) => {
  await requireAdmin();
  const id = text(formData, "id");
  const odds = int(formData, "odds");
  if (odds == null || odds < 1 || odds > 50) throw new Error("Cote entre 1 et 50.");
  const code = text(formData, "code").toUpperCase();
  const row = {
    first_name: text(formData, "first_name"),
    last_name: text(formData, "last_name"),
    code: code || null,
    number: int(formData, "number"),
    nation_code: text(formData, "nation_code").toUpperCase() || null,
    team_id: text(formData, "team_id") || null,
    odds,
    active: formData.get("active") === "on",
  };
  if (!row.first_name || !row.last_name) throw new Error("Prénom et nom obligatoires.");
  const admin = createAdminClient();
  const { error } = id ? await admin.from("drivers").update(row).eq("id", id) : await admin.from("drivers").insert(row);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/f1", "layout");
});

/** Import CSV des pilotes : crée les écuries manquantes, met à jour un pilote existant (même nom). */
export const importDrivers = adminFormAction(async (formData) => {
  await requireAdmin();
  const { rows, errors } = parseDriversCsv(text(formData, "csv"));
  if (errors.length > 0) throw new Error(errors.join(" "));
  if (rows.length === 0) throw new Error("Aucune ligne à importer.");
  const admin = createAdminClient();
  const { data: teams } = await admin.from("teams").select("id, name");
  const teamId = new Map((teams ?? []).map((t) => [t.name.toLowerCase(), t.id as string]));
  for (const name of [...new Set(rows.map((r) => r.team).filter((t): t is string => !!t))]) {
    if (teamId.has(name.toLowerCase())) continue;
    const { data, error } = await admin.from("teams").insert({ name }).select("id").single();
    if (error) throw new Error(error.message);
    teamId.set(name.toLowerCase(), data.id);
  }
  const { data: existing } = await admin.from("drivers").select("id, first_name, last_name");
  const key = (f: string, l: string) => `${f.toLowerCase()}|${l.toLowerCase()}`;
  const existingId = new Map((existing ?? []).map((d) => [key(d.first_name, d.last_name), d.id as string]));
  for (const r of rows) {
    const row = {
      first_name: r.first_name,
      last_name: r.last_name,
      code: r.code,
      number: r.number,
      nation_code: r.nation_code,
      team_id: r.team ? (teamId.get(r.team.toLowerCase()) ?? null) : null,
      active: true,
      ...(r.odds != null ? { odds: r.odds } : {}),
    };
    const id = existingId.get(key(r.first_name, r.last_name));
    const { error } = id ? await admin.from("drivers").update(row).eq("id", id) : await admin.from("drivers").insert(row);
    if (error) throw new Error(error.message);
  }
  revalidatePath("/admin/f1", "layout");
});
