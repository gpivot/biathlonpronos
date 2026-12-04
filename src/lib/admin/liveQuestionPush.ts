import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath, revalidateTag } from "next/cache";
import { PUBLIC_DATA_TAG } from "@/lib/publicCache";
import { sendPush } from "@/lib/push/send";
import { BONUS_QUESTION_POINTS } from "@/lib/bonusQuestions";

/**
 * Notification push d'une question live qui s'ouvre. Ne lève jamais d'erreur : la question est
 * ouverte même si l'envoi échoue (les joueurs la voient alors sur l'accueil et en pop-up).
 */
export async function sendLiveQuestionPush(question: { race_id: string; question: string }): Promise<string> {
  try {
    const report = await sendPush(
      {
        title: `🔴 Question live · +${BONUS_QUESTION_POINTS} pts`,
        body: question.question,
        url: `/courses/${question.race_id}`,
      },
      { preference: "live_push" }
    );
    return `Notification envoyée à ${report.sent} téléphone(s) sur ${report.devices}.`;
  } catch (pushError) {
    return `Notification non envoyée : ${pushError instanceof Error ? pushError.message : "erreur inconnue"}.`;
  }
}

/**
 * Questions live programmées dont l'heure d'ouverture est passée et dont la notification n'est pas
 * encore partie (migration 0054) : chacune est d'abord marquée (push_sent_at), en une seule requête,
 * pour que deux passages simultanés n'envoient jamais deux fois la même notification.
 * Appelé chaque minute par pg_cron (/api/live-questions/cron) et, en secours, tous les quarts d'heure.
 */
export async function pushDueLiveQuestions(admin: SupabaseClient, now: Date = new Date()): Promise<string> {
  const iso = now.toISOString();
  const { data, error } = await admin
    .from("bonus_questions")
    .update({ push_sent_at: iso })
    .eq("kind", "live")
    .is("push_sent_at", null)
    .lte("opens_at", iso)
    .gt("closes_at", iso)
    .select("id, race_id, question");
  if (error) throw new Error(error.message);
  const due = (data ?? []) as { id: string; race_id: string; question: string }[];
  if (due.length === 0) return "Questions live : aucune à notifier.";
  // La question apparaît sur les pages mises en cache (page de la course, accueil).
  revalidatePath("/", "layout");
  revalidateTag(PUBLIC_DATA_TAG);
  const notes: string[] = [];
  for (const q of due) notes.push(`« ${q.question} » : ${await sendLiveQuestionPush(q)}`);
  return `Questions live : ${notes.join(" ")}`;
}
