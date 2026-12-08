/**
 * Pop-up d'invitation à la ligue Grand Bornand 2K26 (demande de Guillaume, 08/12/2026) : les
 * joueurs qui créent leur compte pendant la campagne du Grand-Bornand sont invités, une fois, à
 * rejoindre la ligue qui part de zéro au Grand-Bornand (ligue avec une étape de départ, 0056).
 * Pour une autre campagne : changer les dates ci-dessous.
 */

/** Comptes créés à partir de cette date (lundi 7 décembre 2026, 00 h, heure de Paris)… */
export const LEAGUE_INVITE_FROM = "2026-12-06T23:00:00Z";
/** … et jusqu'à la fin de la campagne (dimanche 20 décembre 2026 au soir, heure de Paris). */
export const LEAGUE_INVITE_UNTIL = "2026-12-20T23:00:00Z";

/** La campagne est-elle en cours ? (le pop-up ne s'affiche plus du tout après) */
export function leagueInviteActive(now: Date): boolean {
  return now.getTime() < new Date(LEAGUE_INVITE_UNTIL).getTime();
}

/**
 * Le compte a-t-il été créé pendant la campagne ? Date du compte : fin d'inscription d'un invité
 * devenu joueur (`account_completed_at`, 0048), sinon création du compte Supabase.
 */
export function joinedDuringCampaign(accountCreatedAt: string | null, accountCompletedAt: string | null): boolean {
  const value = accountCompletedAt ?? accountCreatedAt;
  if (!value) return false;
  const t = new Date(value).getTime();
  return t >= new Date(LEAGUE_INVITE_FROM).getTime() && t < new Date(LEAGUE_INVITE_UNTIL).getTime();
}
