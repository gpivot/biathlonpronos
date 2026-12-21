"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminFormAction } from "@/lib/admin/formAction";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { fromParisWallTime } from "@/lib/displayTimeZone";
import { createAdminClient } from "@/rugby/lib/supabase/server";
import { scoreCompetition, scoreMatch } from "@/rugby/lib/admin/scoreMatch";
import { parsePlayersCsv } from "@/rugby/lib/admin/import";
import { OUTCOMES } from "@/teamsport/lib/scoring";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function int(formData: FormData, key: string): number | null {
  const v = text(formData, key);
  if (!v) return null;
  const n = Number(v);
  if (!Number.isInteger(n)) throw new Error(`Valeur non entière : ${v}`);
  return n;
}

const refresh = () => revalidatePath("/admin/rugby", "layout");

// ---------------------------------------------------------------------------------------------
// Compétitions
// ---------------------------------------------------------------------------------------------

export const createCompetition = adminFormAction(async (formData) => {
  await requireAdmin();
  const name = text(formData, "name");
  const season = int(formData, "season");
  if (!name || !season) throw new Error("Nom et saison obligatoires.");
  const { data, error } = await createAdminClient().from("competitions").insert({ name, season, is_visible: false }).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/admin/competition/${data.id}`);
});

export const updateCompetition = adminFormAction(async (formData) => {
  await requireAdmin();
  const id = text(formData, "id");
  const name = text(formData, "name");
  const season = int(formData, "season");
  if (!name || !season) throw new Error("Nom et saison obligatoires.");
  const admin = createAdminClient();
  const { error } = await admin
    .from("competitions")
    .update({ name, season, is_visible: formData.get("is_visible") === "on", winner_team_id: text(formData, "winner_team_id") || null })
    .eq("id", id);
  if (error) throw new Error(error.message);
  // Le vainqueur final change les points du prono du tournoi.
  await scoreCompetition(admin, id);
  refresh();
});

/** Équipes engagées : ajout (cote 10 par défaut) et cotes du tournoi. */
export const addCompetitionTeam = adminFormAction(async (formData) => {
  await requireAdmin();
  const { error } = await createAdminClient()
    .from("competition_teams")
    .insert({ competition_id: text(formData, "competition_id"), team_id: text(formData, "team_id"), odds: int(formData, "odds") ?? 10 });
  if (error) throw new Error(error.message);
  refresh();
});

export const saveCompetitionTeams = adminFormAction(async (formData) => {
  await requireAdmin();
  const competitionId = text(formData, "competition_id");
  const admin = createAdminClient();
  for (const [key] of formData.entries()) {
    const m = key.match(/^odds__(.+)$/);
    if (!m) continue;
    const odds = int(formData, key);
    if (odds == null || odds < 1 || odds > 50) throw new Error("Cote d'équipe entre 1 et 50.");
    const { error } = await admin.from("competition_teams").update({ odds }).eq("competition_id", competitionId).eq("team_id", m[1]);
    if (error) throw new Error(error.message);
  }
  await scoreCompetition(admin, competitionId);
  refresh();
});

export const removeCompetitionTeam = adminFormAction(async (formData) => {
  await requireAdmin();
  const { error } = await createAdminClient()
    .from("competition_teams")
    .delete()
    .eq("competition_id", text(formData, "competition_id"))
    .eq("team_id", text(formData, "team_id"));
  if (error) throw new Error(error.message);
  refresh();
});

// ---------------------------------------------------------------------------------------------
// Matchs
// ---------------------------------------------------------------------------------------------

function matchFields(formData: FormData) {
  const round = int(formData, "round");
  const home = text(formData, "home_team_id");
  const away = text(formData, "away_team_id");
  const kickoff = text(formData, "kickoff_at");
  if (!round || !home || !away || !kickoff) throw new Error("Journée, équipes et coup d'envoi obligatoires.");
  if (home === away) throw new Error("Deux équipes différentes, s'il te plaît.");
  return {
    round,
    round_label: text(formData, "round_label") || null,
    home_team_id: home,
    away_team_id: away,
    kickoff_at: fromParisWallTime(kickoff).toISOString(),
    venue: text(formData, "venue") || null,
    perfect_score: formData.get("perfect_score") === "on",
  };
}

export const createMatch = adminFormAction(async (formData) => {
  await requireAdmin();
  const { data, error } = await createAdminClient()
    .from("matches")
    .insert({ ...matchFields(formData), competition_id: text(formData, "competition_id") })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  redirect(`/admin/match/${data.id}`);
});

export const updateMatch = adminFormAction(async (formData) => {
  await requireAdmin();
  const id = text(formData, "id");
  const admin = createAdminClient();
  const { error } = await admin.from("matches").update(matchFields(formData)).eq("id", id);
  if (error) throw new Error(error.message);
  await scoreMatch(admin, id);
  refresh();
});

export const deleteMatch = adminFormAction(async (formData) => {
  await requireAdmin();
  const id = text(formData, "id");
  const admin = createAdminClient();
  const { data: m } = await admin.from("matches").select("competition_id").eq("id", id).single();
  const { error } = await admin.from("matches").delete().eq("id", id);
  if (error) throw new Error(error.message);
  if (m) {
    await scoreCompetition(admin, m.competition_id);
    redirect(`/admin/competition/${m.competition_id}`);
  }
});

/** Cotes des 9 issues (1 à 50) ; une case vide retire l'issue du choix des joueurs. */
export const saveMatchOdds = adminFormAction(async (formData) => {
  await requireAdmin();
  const id = text(formData, "id");
  const odds: Record<string, number> = {};
  for (const o of OUTCOMES) {
    const v = int(formData, `odds_${o}`);
    if (v == null) continue;
    if (v < 1 || v > 50) throw new Error(`Cote ${o} entre 1 et 50.`);
    odds[o] = v;
  }
  const admin = createAdminClient();
  const { error } = await admin.from("matches").update({ odds }).eq("id", id);
  if (error) throw new Error(error.message);
  await scoreMatch(admin, id);
  refresh();
});

/** Joueurs proposés : tous les joueurs actifs des deux équipes, avec leur cote du moment. */
export const fillMatchPlayers = adminFormAction(async (formData) => {
  await requireAdmin();
  const matchId = text(formData, "match_id");
  const admin = createAdminClient();
  const { data: match, error } = await admin.from("matches").select("home_team_id, away_team_id").eq("id", matchId).single();
  if (error) throw new Error(error.message);
  const [{ data: players }, { data: existing }] = await Promise.all([
    admin.from("players").select("id, team_id, odds").eq("active", true).in("team_id", [match.home_team_id, match.away_team_id]),
    admin.from("match_players").select("player_id").eq("match_id", matchId),
  ]);
  const have = new Set((existing ?? []).map((e) => e.player_id));
  const rows = (players ?? []).filter((p) => !have.has(p.id)).map((p) => ({ match_id: matchId, player_id: p.id, team_id: p.team_id, odds: p.odds }));
  if (rows.length) {
    const { error: insertError } = await admin.from("match_players").insert(rows);
    if (insertError) throw new Error(insertError.message);
  }
  refresh();
});

export const removeMatchPlayer = adminFormAction(async (formData) => {
  await requireAdmin();
  const matchId = text(formData, "match_id");
  const admin = createAdminClient();
  const { error } = await admin.from("match_players").delete().eq("match_id", matchId).eq("player_id", text(formData, "player_id"));
  if (error) throw new Error(error.message);
  await scoreMatch(admin, matchId);
  refresh();
});

/**
 * Score final et feuille de marque : score des deux équipes, cote et points marqués de chaque
 * joueur proposé. Les points du match (et du prono du tournoi) sont recalculés.
 */
export const saveMatchResult = adminFormAction(async (formData) => {
  await requireAdmin();
  const id = text(formData, "id");
  const home = int(formData, "home_score");
  const away = int(formData, "away_score");
  if ((home == null) !== (away == null)) throw new Error("Saisis les deux scores, ou aucun.");
  const admin = createAdminClient();
  const { error } = await admin.from("matches").update({ home_score: home, away_score: away }).eq("id", id);
  if (error) throw new Error(error.message);
  for (const [key] of formData.entries()) {
    const m = key.match(/^(.+)__odds$/);
    if (!m) continue;
    const odds = int(formData, key);
    if (odds == null || odds < 1 || odds > 20) throw new Error("Cote de joueur entre 1 et 20.");
    const scored = int(formData, `${m[1]}__points`);
    const { error: e } = await admin.from("match_players").update({ odds, points_scored: scored }).eq("match_id", id).eq("player_id", m[1]);
    if (e) throw new Error(e.message);
  }
  await scoreMatch(admin, id);
  refresh();
});

export const recomputeMatch = adminFormAction(async (formData) => {
  await requireAdmin();
  await scoreMatch(createAdminClient(), text(formData, "id"));
});

// ---------------------------------------------------------------------------------------------
// Équipes et joueurs
// ---------------------------------------------------------------------------------------------

export const saveTeam = adminFormAction(async (formData) => {
  await requireAdmin();
  const id = text(formData, "id");
  const color = text(formData, "color");
  const short = text(formData, "short_name").toUpperCase();
  const row = {
    name: text(formData, "name"),
    country_code: text(formData, "country_code").toUpperCase() || null,
    short_name: /^[A-Z]{3}$/.test(short) ? short : null,
    color: /^#[0-9a-fA-F]{6}$/.test(color) ? color : null,
  };
  if (!row.name) throw new Error("Nom de l'équipe obligatoire.");
  const admin = createAdminClient();
  const { error } = id ? await admin.from("teams").update(row).eq("id", id) : await admin.from("teams").insert(row);
  if (error) throw new Error(error.message);
  refresh();
});

export const savePlayer = adminFormAction(async (formData) => {
  await requireAdmin();
  const id = text(formData, "id");
  const odds = int(formData, "odds");
  if (odds == null || odds < 1 || odds > 20) throw new Error("Cote entre 1 et 20.");
  const row = {
    team_id: text(formData, "team_id"),
    first_name: text(formData, "first_name"),
    last_name: text(formData, "last_name"),
    position: text(formData, "position") || null,
    odds,
    active: formData.get("active") === "on",
  };
  if (!row.team_id || !row.first_name || !row.last_name) throw new Error("Équipe, prénom et nom obligatoires.");
  const admin = createAdminClient();
  const { error } = id ? await admin.from("players").update(row).eq("id", id) : await admin.from("players").insert(row);
  if (error) throw new Error(error.message);
  refresh();
});

/** Import CSV : Équipe ; Prénom ; Nom ; Poste ; Cote. Crée les équipes manquantes, met à jour un joueur connu. */
export const importPlayers = adminFormAction(async (formData) => {
  await requireAdmin();
  const { rows, errors } = parsePlayersCsv(text(formData, "csv"));
  if (errors.length) throw new Error(errors.join(" "));
  if (!rows.length) throw new Error("Aucune ligne à importer.");
  const admin = createAdminClient();
  const { data: teams } = await admin.from("teams").select("id, name");
  const teamId = new Map((teams ?? []).map((t) => [t.name.toLowerCase(), t.id as string]));
  for (const name of [...new Set(rows.map((r) => r.team))]) {
    if (teamId.has(name.toLowerCase())) continue;
    const { data, error } = await admin.from("teams").insert({ name }).select("id").single();
    if (error) throw new Error(error.message);
    teamId.set(name.toLowerCase(), data.id);
  }
  const { data: existing } = await admin.from("players").select("id, team_id, first_name, last_name");
  const key = (team: string, f: string, l: string) => `${team}|${f.toLowerCase()}|${l.toLowerCase()}`;
  const existingId = new Map((existing ?? []).map((p) => [key(p.team_id, p.first_name, p.last_name), p.id as string]));
  for (const r of rows) {
    const team = teamId.get(r.team.toLowerCase())!;
    const row = { team_id: team, first_name: r.first_name, last_name: r.last_name, position: r.position, active: true, ...(r.odds != null ? { odds: r.odds } : {}) };
    const id = existingId.get(key(team, r.first_name, r.last_name));
    const { error } = id ? await admin.from("players").update(row).eq("id", id) : await admin.from("players").insert(row);
    if (error) throw new Error(error.message);
  }
  refresh();
});
