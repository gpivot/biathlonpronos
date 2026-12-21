import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/admin/fetchAll";
import { sendPush } from "@/lib/push/send";
import { readServiceAccount } from "@/lib/push/fcm";
import { alreadySent, pushUserIds, recordSends } from "@/lib/notifications/jobs";
import { loadPlayerSettings } from "@/lib/notifications/preferences";
import { notificationTexts } from "@/lib/notifications/texts";
import { REMINDER_LEAD_MS } from "@/lib/notifications/plan";
import { createAdminClient as createTennisAdminClient } from "./supabase/server";

/**
 * Notifications TennisPronos (téléphone seulement pour l'instant, mêmes réglages du profil que le
 * biathlon) : fin d'un tour (points et carte gagnée) et rappel 2 h avant la fermeture d'un tour
 * pour qui n'a pas pronostiqué tous ses matchs. Liens avec ?sport=tennis pour ouvrir l'univers
 * tennis dans l'appli commune.
 */

const ROUND_KEYS = ["", "round1", "round2", "round3", "round4", "round5", "round6", "round7"];

function roundLabel(locale: string, round: number): string {
  return tennisText(locale, ROUND_KEYS[round]);
}

/** Textes tennis des notifications (namespace Notifications des messages communs). */
function tennisText(locale: string, key: string, values?: Record<string, string | number>): string {
  const texts = notificationTexts(locale);
  return texts.t(`tennis_${key}` as "footer", values as never);
}

/** Fin d'un tour (les deux tableaux joués) : points du tour et carte gagnée. */
export async function notifyTennisRound(admin: SupabaseClient, tournamentId: string, round: number): Promise<string> {
  if (!readServiceAccount()) return "";
  const tennis = createTennisAdminClient();
  const ledger = await fetchAll<{ user_id: string; points: number }>((from, to) =>
    tennis.from("score_ledger").select("user_id, points").eq("tournament_id", tournamentId).eq("source", "match").eq("round", round).order("id").range(from, to)
  );
  const points = new Map<string, number>();
  for (const l of ledger) points.set(l.user_id, (points.get(l.user_id) ?? 0) + l.points);
  const ref = `tennis:${tournamentId}:${round}`;
  const sent = await alreadySent(admin, "results", [ref], "push");
  const userIds = [...points.keys()].filter((id) => !sent.has(`${ref}:${id}`));
  if (userIds.length === 0) return "";
  const report = await sendPush(
    ({ userId, locale }) => ({
      title: tennisText(locale, "roundPushTitle", { round: roundLabel(locale, round) }),
      body: tennisText(locale, round < 7 ? "roundPushBody" : "roundPushBodyFinal", { points: points.get(userId) ?? 0 }),
      url: `/tournois/${tournamentId}?tour=${Math.min(round + 1, 7)}&sport=tennis`,
    }),
    { userIds, preference: "results_push", spreadMs: 15_000 }
  );
  await recordSends(admin, report.userIds.map((userId) => ({ kind: "results", ref, user_id: userId, channel: "push" as const })));
  return report.sent > 0 ? ` Fin du tour notifiée sur ${report.sent} téléphone(s).` : "";
}

/** Rappel 2 h avant la fermeture d'un tour, pour les joueurs tennis à qui il manque des pronos. */
export async function runTennisReminders(admin: SupabaseClient, now: Date): Promise<string> {
  if (!readServiceAccount()) return "Tennis : notifications téléphone non configurées.";
  const tennis = createTennisAdminClient();
  const { data: rounds, error } = await tennis
    .from("rounds")
    .select("tournament_id, draw, round, locks_at, tournaments!inner(is_visible)")
    .eq("tournaments.is_visible", true)
    .gt("locks_at", now.toISOString())
    .lte("locks_at", new Date(now.getTime() + REMINDER_LEAD_MS).toISOString());
  if (error) throw new Error(error.message);
  if (!rounds || rounds.length === 0) return "Tennis : aucun tour ne ferme dans les 2 h.";

  const { data: members } = await admin.from("player_sports").select("user_id").eq("sport", "tennis");
  const tennisPlayers = new Set((members ?? []).map((m) => m.user_id as string));
  const phones = (await pushUserIds(admin)).filter((id) => tennisPlayers.has(id));
  const settings = await loadPlayerSettings(admin, phones);
  const candidates = phones.filter((id) => settings.get(id)?.prefs.reminder_push);
  let total = 0;

  for (const r of rounds) {
    const ref = `tennis:${r.tournament_id}:${r.draw}:${r.round}`;
    const { data: matches } = await tennis
      .from("matches")
      .select("id")
      .eq("tournament_id", r.tournament_id)
      .eq("draw", r.draw)
      .eq("round", r.round)
      .not("player1_id", "is", null)
      .not("player2_id", "is", null);
    const ids = (matches ?? []).map((m) => m.id);
    if (ids.length === 0) continue;
    const picks = await fetchAll<{ user_id: string }>((from, to) =>
      tennis.from("match_predictions").select("user_id").in("match_id", ids).order("user_id").range(from, to)
    );
    const count = new Map<string, number>();
    for (const p of picks) count.set(p.user_id, (count.get(p.user_id) ?? 0) + 1);
    const sent = await alreadySent(admin, "reminder", [ref], "push");
    const due = candidates.filter((id) => (count.get(id) ?? 0) < ids.length && !sent.has(`${ref}:${id}`));
    if (due.length === 0) continue;
    const report = await sendPush(
      ({ userId, locale }) => ({
        title: tennisText(locale, "reminderPushTitle"),
        body: tennisText(locale, "reminderPushBody", {
          round: roundLabel(locale, r.round),
          draw: tennisText(locale, r.draw === "M" ? "men" : "women"),
          missing: ids.length - (count.get(userId) ?? 0),
        }),
        url: `/tournois/${r.tournament_id}?tableau=${r.draw}&tour=${r.round}&sport=tennis`,
      }),
      { userIds: due, preference: "reminder_push" }
    );
    await recordSends(admin, report.userIds.map((userId) => ({ kind: "reminder", ref, user_id: userId, channel: "push" as const })));
    total += report.sent;
  }
  return `Tennis : ${total} rappel(s) envoyé(s).`;
}
