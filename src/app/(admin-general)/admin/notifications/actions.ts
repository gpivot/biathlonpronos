"use server";

import { requireAdmin } from "@/lib/admin/requireAdmin";
import { createAdminClient } from "@/lib/supabase/server";
import { sendPush, type PushReport } from "@/lib/push/send";
import { readServiceAccount } from "@/lib/push/fcm";
import { isEmailConfigured } from "@/lib/notifications/email";
import { audienceSport, loadNewsRecipients, parseAudience, withSport, type NewsAudience } from "@/lib/notifications/audience";
import { sendNewsEmail } from "@/lib/notifications/jobs";
import { SPORT_BRANDS } from "@/config/sport";

const NO_AUDIENCE = "Choisis au moins un sport, ou coche « Notification globale ».";

export type SendNotificationResult =
  | { ok: true; report: PushReport | null; email: { recipients: number; sent: number } | null; notes: string[] }
  | { ok: false; error: string };

/** Nombre de joueurs visés, affiché dans la demande de confirmation avant l'envoi. */
export async function countRecipients(rawAudience: NewsAudience): Promise<{ ok: true; push: number; email: number } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const audience = parseAudience(rawAudience);
    if (!audience || audience.type === "me") return { ok: false, error: NO_AUDIENCE };
    const recipients = await loadNewsRecipients(createAdminClient(), audience);
    return { ok: true, push: recipients.push.length, email: recipients.email.length };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Erreur inconnue." };
  }
}

/**
 * Envoie une nouvelle du jeu depuis l'admin général : à l'admin seul (test), aux joueurs classés
 * des sports cochés, ou à tous les comptes (case « globale »). Sur les téléphones (sauf ceux qui
 * ont coupé « Nouvelles du jeu ») et, si demandé, par e-mail aux joueurs qui l'ont accepté.
 */
export async function sendNotification(input: {
  title: string;
  body: string;
  url: string;
  audience: NewsAudience;
  channels: { push: boolean; email: boolean };
}): Promise<SendNotificationResult> {
  try {
    const adminId = await requireAdmin();
    const title = input.title.trim();
    const body = input.body.trim();
    const page = input.url.trim();
    if (!title || !body) return { ok: false, error: "Titre et texte obligatoires." };
    if (title.length > 100 || body.length > 2000) return { ok: false, error: "Texte trop long." };
    if (page && (!page.startsWith("/") || page.startsWith("//"))) {
      return { ok: false, error: "Le lien doit être une page du site, qui commence par « / »." };
    }
    if (!input.channels.push && !input.channels.email) return { ok: false, error: "Choisis l'appli, l'e-mail ou les deux." };
    const audience = parseAudience(input.audience);
    if (!audience) return { ok: false, error: NO_AUDIENCE };

    const admin = createAdminClient();
    const recipients = audience.type === "me" ? { push: [adminId], email: [adminId] } : await loadNewsRecipients(admin, audience);
    const sport = audienceSport(audience);
    const url = withSport(page || "/", sport);
    const notes: string[] = [];
    let report: PushReport | null = null;
    let email: { recipients: number; sent: number } | null = null;

    if (input.channels.push) {
      if (!readServiceAccount()) notes.push("Appli : Firebase n'est pas branché.");
      else if (body.length > 400) notes.push("Appli : texte trop long pour une notification (400 caractères maximum).");
      else report = await sendPush({ title, body, url }, { userIds: recipients.push, preference: "news_push" });
    }
    if (input.channels.email) {
      if (!isEmailConfigured()) notes.push("E-mail : RESEND_API_KEY n'est pas renseignée sur Vercel.");
      else email = await sendNewsEmail(admin, { title, body, url, brand: sport ? SPORT_BRANDS[sport] : undefined }, recipients.email);
    }
    return { ok: true, report, email, notes };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Erreur inconnue." };
  }
}
