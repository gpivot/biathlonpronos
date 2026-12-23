import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { getAdminProfile } from "@/lib/clock";
import { F1_SPORT, RUGBY_SPORT, SPORT_HEADER, TENNIS_SPORT } from "@/config/sport";
import { BottomNavBar, type NavHref } from "./BottomNavBar";

export async function BottomNav({ active }: { active?: NavHref }) {
  // Pages communes (ex. /compte) vues dans l'univers tennis, F1 ou rugby : son propre menu est déjà dans le layout.
  const sport = headers().get(SPORT_HEADER);
  if (sport === TENNIS_SPORT || sport === F1_SPORT || sport === RUGBY_SPORT) return null;
  const [t, { isAdmin }] = await Promise.all([getTranslations("Nav"), getAdminProfile()]);
  const labels = { home: t("home"), stages: t("stages"), standings: t("standings"), leagues: t("leagues"), admin: t("admin") };
  return <BottomNavBar labels={labels} isAdmin={isAdmin} active={active} />;
}
