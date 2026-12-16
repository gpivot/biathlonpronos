import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { headers } from "next/headers";
import { routing } from "./routing";
import { withBrand } from "../config/brand";
import { SPORT_HEADER, VELO_SPORT } from "../config/sport";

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
  const messages =
    sport === VELO_SPORT
      ? (await import(`../../messages/velo/${locale}.json`)).default
      : withBrand((await import(`../../messages/${locale}.json`)).default);

  return { locale, messages };
});
