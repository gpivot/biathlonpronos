"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminFormAction } from "@/lib/admin/formAction";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { fromParisWallTime } from "@/lib/displayTimeZone";
import { getClock } from "@/lib/clock";
import { createAdminClient as createPublicAdminClient } from "@/lib/supabase/server";
import { notifyTennisRound } from "@/tennis/lib/notifications";
import { createAdminClient } from "@/tennis/lib/supabase/server";
import { saveMatchResult } from "@/tennis/lib/admin/saveResult";
import { askClaude, buildDrawPrompt, fetchAiRoundResults, parseDrawAnswer, type AiMatchRow } from "@/tennis/lib/admin/aiMatchResults";
import { drawToCsv, parseDrawCsv } from "@/tennis/lib/admin/drawImport";
import { importDraw } from "@/tennis/lib/admin/importDraw";
import { ROUNDS, type Draw, type Round } from "@/tennis/lib/scoring/rules";
import type { ResultInput } from "@/tennis/lib/admin/results";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function wallTime(formData: FormData, key: string): string | null {
  const v = text(formData, key);
  return v ? fromParisWallTime(v).toISOString() : null;
}

export const createTournament = adminFormAction(async (formData) => {
  await requireAdmin();
  const name = text(formData, "name");
  const startsOn = text(formData, "starts_on");
  const endsOn = text(formData, "ends_on");
  if (!name || !startsOn || !endsOn) throw new Error("Nom et dates obligatoires.");
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("tournaments")
    .insert({ name, starts_on: startsOn, ends_on: endsOn, picks_lock_at: wallTime(formData, "picks_lock_at"), is_visible: false })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  redirect(`/admin/tournois/${data.id}`);
});

export const updateTournament = adminFormAction(async (formData) => {
  await requireAdmin();
  const id = text(formData, "id");
  const { error } = await createAdminClient()
    .from("tournaments")
    .update({
      name: text(formData, "name"),
      starts_on: text(formData, "starts_on"),
      ends_on: text(formData, "ends_on"),
      picks_lock_at: wallTime(formData, "picks_lock_at"),
      is_visible: formData.get("is_visible") === "on",
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/tennis", "layout");
});

/** Heures de fermeture des 7 tours d'un tableau (début du premier match du tour). */
export const saveRoundLocks = adminFormAction(async (formData) => {
  await requireAdmin();
  const tournamentId = text(formData, "tournament_id");
  const draw = text(formData, "draw") as Draw;
  const rows = ROUNDS.map((round) => ({ round, locks_at: wallTime(formData, `round_${round}`) })).filter((r) => r.locks_at);
  const admin = createAdminClient();
  if (rows.length > 0) {
    const { error } = await admin
      .from("rounds")
      .upsert(rows.map((r) => ({ tournament_id: tournamentId, draw, ...r })), { onConflict: "tournament_id,draw,round" });
    if (error) throw new Error(error.message);
  }
  revalidatePath("/admin/tennis", "layout");
});

export interface SaveResultState {
  ok: boolean;
  message: string;
}

/** Enregistre (ou efface, `input` null) le résultat d'un match et recalcule ses points. */
export async function saveResult(matchId: string, input: ResultInput | null): Promise<SaveResultState> {
  try {
    await requireAdmin();
    const { now } = await getClock();
    const { scored, cards, roundComplete } = await saveMatchResult(createAdminClient(), matchId, input, now);
    // Tour terminé dans les deux tableaux : notification « points du tour et carte » (une seule fois).
    let pushNote = "";
    if (roundComplete) {
      const { data: m } = await createAdminClient().from("matches").select("tournament_id, round").eq("id", matchId).single();
      if (m) pushNote = await notifyTennisRound(createPublicAdminClient(), m.tournament_id, m.round).catch((e) => ` Notification non envoyée : ${e instanceof Error ? e.message : "erreur"}.`);
    }
    revalidatePath("/admin/tennis", "layout");
    revalidatePath("/[locale]/tennis", "layout");
    return { ok: true, message: input
        ? `Enregistré ✓ (${scored} prono(s) noté(s))${cards != null ? ` · tour complet : ${cards} carte(s) distribuée(s)` : ""}${pushNote}`
        : "Résultat effacé." };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Erreur inconnue." };
  }
}

export interface AiRoundState {
  ok: boolean;
  message: string;
  rows: Array<AiMatchRow & { matchId: string }>;
  warnings: string[];
  sources: Array<{ name: string; url: string }>;
}

/** Résultats du tour cherchés par l'IA, pour pré-remplir les matchs (rien n'est enregistré). */
export async function loadAiRound(tournamentId: string, draw: Draw, round: Round, referenceUrl?: string): Promise<AiRoundState> {
  const empty = { rows: [], warnings: [], sources: [] };
  try {
    await requireAdmin();
    const admin = createAdminClient();
    const [{ data: tournament }, { data: matches }] = await Promise.all([
      admin.from("tournaments").select("name, starts_on, ends_on").eq("id", tournamentId).single(),
      admin
        .from("matches")
        .select("id, position, p1:players!matches_player1_id_fkey(first_name, last_name), p2:players!matches_player2_id_fkey(first_name, last_name)")
        .eq("tournament_id", tournamentId)
        .eq("draw", draw)
        .eq("round", round)
        .not("player1_id", "is", null)
        .not("player2_id", "is", null)
        .is("winner_id", null)
        .order("position"),
    ]);
    if (!tournament) return { ok: false, message: "Tournoi introuvable.", ...empty };
    const list = (matches ?? []) as any[];
    if (list.length === 0) return { ok: false, message: "Aucun match à compléter dans ce tour.", ...empty };
    const name = (p: any) => `${p?.first_name ?? ""} ${p?.last_name ?? ""}`.trim();
    const { result, model } = await fetchAiRoundResults({
      tournamentName: tournament.name,
      startsOn: tournament.starts_on,
      endsOn: tournament.ends_on,
      draw,
      round,
      matches: list.map((m, i) => ({ index: i + 1, player1: name(m.p1), player2: name(m.p2) })),
      referenceUrl: referenceUrl?.trim() || null,
    });
    const rows = result.rows
      .filter((r) => r.winner && list[r.index - 1])
      .map((r) => ({ ...r, matchId: list[r.index - 1].id as string }));
    const warnings = [
      ...rows.filter((r) => r.disputed).map((r) => `Match ${r.index} : sources en désaccord.${r.note ? ` ${r.note}` : ""}`),
      ...rows.filter((r) => !r.disputed && r.sources.length < 2).map((r) => `Match ${r.index} : une seule source.`),
      ...result.notes,
    ];
    return {
      ok: rows.length > 0,
      message:
        rows.length > 0
          ? `${rows.length} résultat(s) sur ${list.length} trouvés par l'IA (${model}) : vérifie puis enregistre match par match.`
          : "L'IA n'a trouvé aucun résultat publié pour ce tour. Réessaie plus tard ou donne l'adresse de la page des résultats.",
      rows,
      warnings,
      sources: result.sources,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Erreur IA inconnue.", ...empty };
  }
}

export interface DrawImportState {
  ok: boolean;
  message: string;
  errors: string[];
  csv?: string;
  sources?: Array<{ name: string; url: string }>;
}

/** Import du tableau (CSV relu par l'admin) : joueurs, engagés, matchs du 1er tour. */
export async function importDrawCsv(tournamentId: string, draw: Draw, csvText: string): Promise<DrawImportState> {
  try {
    await requireAdmin();
    const { lines, errors } = parseDrawCsv(csvText);
    if (errors.length > 0) return { ok: false, message: "Tableau non importé : corrige ces lignes.", errors };
    const { created, roundsCreated } = await importDraw(createAdminClient(), tournamentId, draw, lines);
    revalidatePath("/admin/tennis", "layout");
    revalidatePath("/[locale]/tennis", "layout");
    return { ok: true, message: `Tableau importé ✓ : ${lines.length} joueurs (${created} nouveau(x) dans la base), 64 matchs du 1er tour.${roundsCreated ? " Horaires des tours proposés (calendrier type d'un Grand Chelem) : vérifie-les." : ""}`, errors: [] };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Erreur inconnue.", errors: [] };
  }
}

/** Tableau cherché par l'IA, rendu en CSV à relire avant import (rien n'est enregistré). */
export async function loadAiDraw(tournamentId: string, draw: Draw, referenceUrl?: string): Promise<DrawImportState> {
  try {
    await requireAdmin();
    const { data: tournament } = await createAdminClient().from("tournaments").select("name, starts_on, ends_on").eq("id", tournamentId).single();
    if (!tournament) return { ok: false, message: "Tournoi introuvable.", errors: [] };
    const { text, model } = await askClaude(
      buildDrawPrompt({ tournamentName: tournament.name, startsOn: tournament.starts_on, endsOn: tournament.ends_on, draw, referenceUrl: referenceUrl?.trim() || null }),
      32000
    );
    const answer = parseDrawAnswer(text);
    if (answer.lines.length === 0) {
      return { ok: false, message: "L'IA n'a pas trouvé ce tableau. Donne l'adresse de la page du tableau ou colle le CSV.", errors: answer.notes };
    }
    const csv = drawToCsv(
      answer.lines.map((l) => ({
        position: l.position,
        firstName: l.firstName,
        lastName: l.lastName,
        nation: l.nation,
        seed: l.seed,
        entryType: ({ "": "direct", Q: "qualifier", WC: "wildcard", LL: "lucky_loser" } as const)[l.entry],
        odds: null,
      }))
    );
    const check = parseDrawCsv(csv);
    return {
      ok: true,
      message: `Tableau trouvé par l'IA (${model}) : ${answer.lines.length} joueurs. Relis-le (cotes selon la grille du règlement, modifiables) puis clique sur Importer.`,
      errors: [...check.errors, ...answer.notes],
      csv,
      sources: answer.sources,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Erreur IA inconnue.", errors: [] };
  }
}
