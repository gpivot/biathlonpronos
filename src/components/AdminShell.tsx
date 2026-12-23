import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AdminFeedbackProvider } from "@/app/(admin-biathlon)/admin/_components/AdminFeedback";
import { MultiSportAutoPreview } from "@/app/(admin-biathlon)/admin/_components/MultiSportAutoPreview";
import type { AdminSection } from "@/config/adminNav";
import { MULTISPORT_HEADER, MULTISPORT_PREVIEW_COOKIE, SPORT, SPORT_HEADER, SPORTS } from "@/config/sport";
import { routing } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { AdminNav } from "./AdminNav";
import { BottomNavBar } from "./BottomNavBar";
import { SimulatedClockBanner } from "./SimulatedClockBanner";

/**
 * Cadre commun du back-office : réservé aux profils avec is_admin = true, menu à deux étages,
 * couleurs du sport affiché. Hors du routing i18n (`middleware.ts`), outil interne jamais traduit.
 */
export async function AdminShell({ section, children }: { section: AdminSection; children: React.ReactNode }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/fr/sign-in");
  const { data: profile } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!profile?.is_admin) redirect("/fr");

  // Langue du joueur (cookie posé par next-intl) pour la barre du bas et la flèche retour.
  const cookieLocale = cookies().get("NEXT_LOCALE")?.value;
  const locale = routing.locales.find((l) => l === cookieLocale) ?? routing.defaultLocale;
  // Aperçu multi-sport coupé sur le vrai site : les autres sports ne s'ouvrent pas, on ne les propose pas.
  const multiSportClosed = headers().get(MULTISPORT_HEADER) === "0";
  const sections: AdminSection[] = ["general", ...(multiSportClosed ? [SPORT] : SPORTS)];

  // Barre du bas des joueurs : ses pages sont celles du biathlon, on ne la montre que dans cet univers.
  const inBiathlon = section === SPORT || (section === "general" && headers().get(SPORT_HEADER) === SPORT);
  const t = inBiathlon ? await getTranslations({ locale, namespace: "Nav" }) : null;

  return (
    <html lang="fr" data-sport={section === "general" || section === SPORT ? undefined : section}>
      <body className="bg-bg text-text">
        <SimulatedClockBanner />
        {/* Vrai site : accès automatique aux autres sports pour l'admin (sauf s'il l'a coupé). */}
        {multiSportClosed && !cookies().get(MULTISPORT_PREVIEW_COOKIE) && <MultiSportAutoPreview />}
        <AdminFeedbackProvider>
          <div className="flex min-h-dvh flex-col">
            <div className="mx-auto w-full max-w-5xl flex-1 px-4 pb-8 pt-2 sm:px-6">
              <AdminNav section={section} sections={sections} homeHref={`/${locale}`} />
              {children}
            </div>
            {/* Barre de navigation du bas gardée dans l'admin, onglet Admin allumé. */}
            {t && (
              <BottomNavBar
                labels={{ home: t("home"), stages: t("stages"), standings: t("standings"), leagues: t("leagues"), admin: t("admin") }}
                isAdmin
                adminActive
                locale={locale}
              />
            )}
          </div>
        </AdminFeedbackProvider>
      </body>
    </html>
  );
}
