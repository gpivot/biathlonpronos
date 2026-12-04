"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { PUBLIC_DATA_TAG } from "@/lib/publicCache";
import { createAdminClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin/requireAdmin";
import { recomputeSeasonStreaks } from "@/lib/admin/raceResults";
import { sendLiveQuestionPush } from "@/lib/admin/liveQuestionPush";
import { DISPLAY_TIME_ZONE, fromParisWallTime } from "@/lib/displayTimeZone";
import {
  BONUS_QUESTION_POINTS,
  LIVE_QUESTION_MAX_MINUTES,
  liveScheduleError,
  bonusQuestionLedgerRows,
  bonusQuestionState,
  cleanOptions,
  type BonusQuestionKind,
} from "@/lib/bonusQuestions";

export type BonusQuestionActionResult = { ok: true; message: string } | { ok: false; message: string };

function fail(error: unknown): BonusQuestionActionResult {
  return { ok: false, message: error instanceof Error ? error.message : "Erreur inconnue." };
}

function revalidate(raceId: string) {
  revalidatePath(`/admin/races/${raceId}`);
  revalidatePath("/", "layout");
  revalidateTag(PUBLIC_DATA_TAG);
}

/** Nouvelle question : publiée tout de suite (avant le départ) ou en brouillon (live, à lancer). */
export async function createBonusQuestion(input: {
  raceId: string;
  kind: BonusQuestionKind;
  question: string;
  options: string[];
}): Promise<BonusQuestionActionResult> {
  try {
    await requireAdmin();
    if (input.kind !== "pre_race" && input.kind !== "live") return { ok: false, message: "Type de question inconnu." };
    const question = input.question.trim();
    if (!question || question.length > 300) return { ok: false, message: "Question obligatoire (300 caractères au plus)." };
    const options = cleanOptions(input.options, input.kind);
    if (!options) {
      return {
        ok: false,
        message:
          input.kind === "live"
            ? "Une question live a exactement 2 réponses (80 caractères au plus)."
            : "Il faut 2 à 4 réponses (80 caractères au plus).",
      };
    }
    const { error } = await createAdminClient()
      .from("bonus_questions")
      .insert({ race_id: input.raceId, kind: input.kind, question, options });
    if (error) throw new Error(error.message);
    revalidate(input.raceId);
    return {
      ok: true,
      message: input.kind === "live" ? "Question live enregistrée. Lance-la pendant la course." : "Question publiée sur la page de la course.",
    };
  } catch (error) {
    return fail(error);
  }
}

/** Lance une question live : ouverte `minutes` minutes à partir de maintenant, notification à tous. */
export async function launchLiveQuestion(questionId: string, minutes: number): Promise<BonusQuestionActionResult> {
  try {
    await requireAdmin();
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > LIVE_QUESTION_MAX_MINUTES) {
      return { ok: false, message: `Durée entre 1 et ${LIVE_QUESTION_MAX_MINUTES} minutes.` };
    }
    const admin = createAdminClient();
    const { data: question, error: readError } = await admin
      .from("bonus_questions")
      .select("id, race_id, kind, question, opens_at")
      .eq("id", questionId)
      .single();
    if (readError || !question) throw new Error(readError?.message ?? "Question introuvable.");
    if (question.kind !== "live") return { ok: false, message: "Seule une question live se lance." };
    if (question.opens_at) return { ok: false, message: "Cette question a déjà été lancée." };

    // Heure réelle : la question se joue pendant la vraie course, même si l'horloge est simulée.
    const opensAt = new Date();
    const closesAt = new Date(opensAt.getTime() + minutes * 60_000);
    const { error } = await admin
      .from("bonus_questions")
      .update({ opens_at: opensAt.toISOString(), closes_at: closesAt.toISOString(), push_sent_at: opensAt.toISOString() })
      .eq("id", questionId)
      .is("opens_at", null);
    if (error) throw new Error(error.message);
    revalidate(question.race_id);

    const pushNote = await sendLiveQuestionPush(question);
    return { ok: true, message: `Question ouverte pendant ${minutes} min. ${pushNote}` };
  } catch (error) {
    return fail(error);
  }
}

/**
 * Programme une question live en brouillon : elle s'ouvrira à `wallTime` (heure de Paris, format
 * d'un champ datetime-local « 2026-12-05T14:20 ») pendant `minutes` minutes. La notification part
 * à l'heure dite (tâche pg_cron de la migration 0054, /api/live-questions/cron).
 */
export async function scheduleLiveQuestion(questionId: string, wallTime: string, minutes: number): Promise<BonusQuestionActionResult> {
  try {
    await requireAdmin();
    if (typeof wallTime !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wallTime)) {
      return { ok: false, message: "Date et heure de publication invalides." };
    }
    const opensAt = fromParisWallTime(wallTime);
    const invalid = liveScheduleError(opensAt, minutes, new Date());
    if (invalid) return { ok: false, message: invalid };
    const closesAt = new Date(opensAt.getTime() + minutes * 60_000);

    const { data, error } = await createAdminClient()
      .from("bonus_questions")
      .update({ opens_at: opensAt.toISOString(), closes_at: closesAt.toISOString(), push_sent_at: null })
      .eq("id", questionId)
      .eq("kind", "live")
      .is("opens_at", null)
      .select("race_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { ok: false, message: "Seule une question live en brouillon se programme." };
    revalidate(data.race_id);
    const when = opensAt.toLocaleString("fr-FR", {
      timeZone: DISPLAY_TIME_ZONE,
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    });
    return {
      ok: true,
      message: `Question programmée ${when} (heure de Paris), ouverte ${minutes} min. La notification partira à ce moment-là.`,
    };
  } catch (error) {
    return fail(error);
  }
}

/** Annule la programmation d'une question live pas encore ouverte : elle redevient un brouillon. */
export async function unscheduleLiveQuestion(questionId: string): Promise<BonusQuestionActionResult> {
  try {
    await requireAdmin();
    const { data, error } = await createAdminClient()
      .from("bonus_questions")
      .update({ opens_at: null, closes_at: null, push_sent_at: null })
      .eq("id", questionId)
      .eq("kind", "live")
      .gt("opens_at", new Date().toISOString())
      .select("race_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { ok: false, message: "Trop tard : la question est déjà ouverte." };
    revalidate(data.race_id);
    return { ok: true, message: "Programmation annulée : la question est de nouveau en brouillon." };
  } catch (error) {
    return fail(error);
  }
}

/** Ferme tout de suite une question live en cours. */
export async function closeLiveQuestion(questionId: string): Promise<BonusQuestionActionResult> {
  try {
    await requireAdmin();
    const admin = createAdminClient();
    const now = new Date().toISOString();
    const { data, error } = await admin
      .from("bonus_questions")
      .update({ closes_at: now })
      .eq("id", questionId)
      .eq("kind", "live")
      .gt("closes_at", now)
      .select("race_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { ok: false, message: "Question déjà fermée." };
    revalidate(data.race_id);
    return { ok: true, message: "Question fermée." };
  } catch (error) {
    return fail(error);
  }
}

/** Supprime une question : ses réponses et les points qu'elle a rapportés disparaissent aussi. */
export async function deleteBonusQuestion(questionId: string): Promise<BonusQuestionActionResult> {
  try {
    await requireAdmin();
    const { data, error } = await createAdminClient()
      .from("bonus_questions")
      .delete()
      .eq("id", questionId)
      .select("race_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data) revalidate(data.race_id);
    return { ok: true, message: "Question supprimée." };
  } catch (error) {
    return fail(error);
  }
}

/**
 * Saisit (ou corrige, ou efface avec null) la bonne réponse d'une question fermée, puis renote :
 * BONUS_QUESTION_POINTS pour chaque bonne réponse, 0 pour les autres (lignes de score_ledger
 * de la question réécrites à chaque fois).
 */
export async function setBonusQuestionAnswer(questionId: string, correctOption: number | null): Promise<BonusQuestionActionResult> {
  try {
    await requireAdmin();
    const admin = createAdminClient();
    const { data: question, error: readError } = await admin
      .from("bonus_questions")
      .select("id, race_id, kind, options, opens_at, closes_at, races(locks_at, stages(season_id))")
      .eq("id", questionId)
      .single();
    if (readError || !question) throw new Error(readError?.message ?? "Question introuvable.");
    const race = question.races as any;
    if (correctOption !== null && (!Number.isInteger(correctOption) || correctOption < 0 || correctOption >= question.options.length)) {
      return { ok: false, message: "Réponse inconnue." };
    }
    // Heure réelle pour une question live, départ de la course (heure réelle) avant le départ.
    if (bonusQuestionState(question as any, race.locks_at, new Date()) !== "closed") {
      return { ok: false, message: "Attends que la question soit fermée pour saisir la bonne réponse." };
    }

    const { error: updateError } = await admin.from("bonus_questions").update({ correct_option: correctOption }).eq("id", questionId);
    if (updateError) throw new Error(updateError.message);

    const { error: deleteError } = await admin.from("score_ledger").delete().eq("bonus_question_id", questionId);
    if (deleteError) throw new Error(deleteError.message);

    let winners = 0;
    if (correctOption !== null) {
      const { data: answers, error: answersError } = await admin
        .from("bonus_answers")
        .select("user_id, option_index")
        .eq("question_id", questionId);
      if (answersError) throw new Error(answersError.message);
      const rows = bonusQuestionLedgerRows(answers ?? [], correctOption, questionId, race.stages.season_id);
      if (rows.length) {
        const { error } = await admin.from("score_ledger").insert(rows);
        if (error) throw new Error(error.message);
      }
      winners = rows.length;
    }
    // Les points des questions bonus comptent pour la série 10/10 : recalcul si la course est notée.
    const { data: raceStatus } = await admin.from("races").select("status").eq("id", question.race_id).single();
    if (raceStatus?.status === "finished") await recomputeSeasonStreaks(admin, race.stages.season_id);
    revalidate(question.race_id);
    return {
      ok: true,
      message:
        correctOption === null
          ? "Bonne réponse effacée, points retirés."
          : `Bonne réponse enregistrée : ${winners} joueur(s) gagnent ${BONUS_QUESTION_POINTS} pts.`,
    };
  } catch (error) {
    return fail(error);
  }
}
