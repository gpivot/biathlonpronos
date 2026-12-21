import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { headers } from "next/headers";
import { routing } from "./routing";
import { withBrand } from "../config/brand";
import { F1_SPORT, RUGBY_SPORT, SPORT_HEADER, TENNIS_SPORT, VELO_SPORT } from "../config/sport";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  // Univers vélo (multi-sport, 16/12/2026) : textes de VéloPronos, rangés dans messages/velo/.
  let sport: string | null = null;
  try {
    sport = headers().get(SPORT_HEADER);
  } catch {
    // Hors requête (génération statique) : biathlon.
  }
  let messages =
    sport === VELO_SPORT
      ? (await import(`../../messages/velo/${locale}.json`)).default
      : withBrand((await import(`../../messages/${locale}.json`)).default);
  // Tennis (17/12/2026) : textes communs du biathlon (connexion, profil…) complétés et remplacés
  // par ceux de TennisPronos (messages/tennis/).
  if (sport === TENNIS_SPORT) messages = { ...messages, ...(await import(`../../messages/tennis/${locale}.json`)).default };

  // F1 (21/12/2026) : même principe que le tennis (messages/f1/).
  if (sport === F1_SPORT) messages = { ...messages, ...(await import(`../../messages/f1/${locale}.json`)).default };
  // Rugby (21/12/2026) : idem (messages/rugby/).
  if (sport === RUGBY_SPORT) messages = { ...messages, ...(await import(`../../messages/rugby/${locale}.json`)).default };

  return { locale, messages };
});
