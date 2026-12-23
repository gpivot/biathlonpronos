import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { NavigationTracker } from "@/components/NavigationTracker";
import { PushRegistrar } from "@/components/PushRegistrar";
import { LiveQuestionPopup } from "@/components/LiveQuestionInvite";
import { LocaleSync } from "@/components/LocaleSync";
import { LeagueInvitePopup } from "@/components/LeagueInvitePopup";
import { GuestNavGuard } from "@/components/GuestNavGuard";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { hasLocale } from "next-intl";
import { notFound, redirect } from "next/navigation";
import { Poppins } from "next/font/google";
import Script from "next/script";
import { SimulatedClockBanner } from "@/components/SimulatedClockBanner";
import { headers } from "next/headers";
import { F1_SPORT, HUB, MULTISPORT_HEADER, RUGBY_SPORT, SPORT, SPORT_HEADER, TENNIS_SPORT, VELO_SPORT } from "@/config/sport";
import { NavigationTracker as VeloNavigationTracker } from "@/velo/components/NavigationTracker";
import { PushRegistrar as VeloPushRegistrar } from "@/velo/components/PushRegistrar";
import { LiveQuestionPopup as VeloLiveQuestionPopup } from "@/velo/components/LiveQuestionInvite";
import { LocaleSync as VeloLocaleSync } from "@/velo/components/LocaleSync";
import { GuestNavGuard as VeloGuestNavGuard } from "@/velo/components/GuestNavGuard";
import { SimulatedClockBanner as VeloSimulatedClockBanner } from "@/velo/components/SimulatedClockBanner";
import { routing, type Locale } from "@/i18n/routing";
import { getAdminProfile } from "@/lib/clock";
import { TennisBottomNav } from "@/tennis/components/TennisBottomNav";
import { F1BottomNav } from "@/f1/components/F1BottomNav";
import { RugbyBottomNav } from "@/rugby/components/RugbyBottomNav";
import "../globals.css";

// Même typographie que VéloPronos (app sœur) : Poppins pour les titres comme pour le texte.
const poppins = Poppins({
  subsets: ["latin"],
  variable: "--font-poppins",
  weight: ["400", "500", "600", "700", "800", "900"],
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// Plein écran sous l'encoche dans l'appli iOS / Android : les marges viennent de env(safe-area-inset-*).
export const viewport: Viewport = { viewportFit: "cover" };

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });
  return { title: t("title"), description: t("description") };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  setRequestLocale(locale as Locale);
  const messages = await getMessages();

  // Univers du sport, choisi par le middleware (multi-sport, 16/12/2026) : couleurs (data-sport) et
  // composants globaux propres à chaque jeu. Les pages vélo vivent sous [locale]/velo.
  const sportHeader = headers().get(SPORT_HEADER);
  const velo = sportHeader === VELO_SPORT;
  // Accueil LesBonsPronos (/fr/sports) : aucun univers chargé, seulement la page.
  const hub = sportHeader === HUB;
  // Vrai site, multi-sport ouvert par le cookie d'aperçu (23/12/2026) : réservé aux admins ; un
  // joueur qui l'aurait quand même est renvoyé au biathlon.
  if (headers().get(MULTISPORT_HEADER) === "admin" && sportHeader !== SPORT && !(await getAdminProfile()).isAdmin) {
    redirect(`/${locale}?sport=${SPORT}`);
  }
  // Tennis (17/12/2026) : univers en construction, seulement ses pages et sa palette.
  const tennis = sportHeader === TENNIS_SPORT;
  const tennisNav = tennis
    ? await Promise.all([getTranslations("Tennis"), getTranslations("Nav"), getAdminProfile()]).then(([t, nav, profile]) => ({
        labels: { home: t("navHome"), standings: t("navStandings"), account: t("navAccount"), admin: nav("admin") },
        isAdmin: profile.isAdmin,
      }))
    : null;
  // F1 (21/12/2026) : univers partiel comme le tennis (ses pages, sa palette et son menu du bas).
  const f1 = sportHeader === F1_SPORT;
  const f1Nav = f1
    ? await Promise.all([getTranslations("F1"), getTranslations("Nav"), getAdminProfile()]).then(([t, nav, profile]) => ({
        labels: { home: t("navHome"), standings: t("navStandings"), rules: t("navRules"), account: t("navAccount"), admin: nav("admin") },
        isAdmin: profile.isAdmin,
      }))
    : null;
  // Rugby (21/12/2026) : univers partiel comme la F1.
  const rugby = sportHeader === RUGBY_SPORT;
  const rugbyNav = rugby
    ? await Promise.all([getTranslations("Rugby"), getTranslations("Nav"), getAdminProfile()]).then(([t, nav, profile]) => ({
        labels: { home: t("navHome"), standings: t("navStandings"), rules: t("navRules"), account: t("navAccount"), admin: nav("admin") },
        isAdmin: profile.isAdmin,
      }))
    : null;

  return (
    <html lang={locale} className={poppins.variable} data-sport={velo ? VELO_SPORT : tennis ? TENNIS_SPORT : f1 ? F1_SPORT : rugby ? RUGBY_SPORT : undefined} suppressHydrationWarning>
      <head>
        {/* Thème clair choisi dans le Profil : appliqué avant l'affichage pour éviter un flash sombre. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("theme")==="light")document.documentElement.classList.add("light")}catch(e){}`,
          }}
        />
      </head>
      <body className="bg-bg text-text font-body">
        {hub ? (
          <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>
        ) : tennis ? (
          <>
            {/* Horloge simulée de l'admin : la même que le biathlon (profiles, effective_now()). */}
            <SimulatedClockBanner />
            <NextIntlClientProvider messages={messages}>
              <div className="flex min-h-dvh flex-col">
                <div className="flex-1">{children}</div>
                <TennisBottomNav labels={tennisNav!.labels} isAdmin={tennisNav!.isAdmin} />
              </div>
            </NextIntlClientProvider>
          </>
        ) : f1 ? (
          <>
            <SimulatedClockBanner />
            <NextIntlClientProvider messages={messages}>
              <div className="flex min-h-dvh flex-col">
                <div className="flex-1">{children}</div>
                <F1BottomNav labels={f1Nav!.labels} isAdmin={f1Nav!.isAdmin} />
              </div>
            </NextIntlClientProvider>
          </>
        ) : rugby ? (
          <>
            <SimulatedClockBanner />
            <NextIntlClientProvider messages={messages}>
              <div className="flex min-h-dvh flex-col">
                <div className="flex-1">{children}</div>
                <RugbyBottomNav labels={rugbyNav!.labels} isAdmin={rugbyNav!.isAdmin} />
              </div>
            </NextIntlClientProvider>
          </>
        ) : velo ? (
          <>
            <VeloSimulatedClockBanner />
            <NextIntlClientProvider messages={messages}>
              <VeloNavigationTracker />
              <VeloPushRegistrar />
              <VeloLiveQuestionPopup />
              <VeloLocaleSync />
              <VeloGuestNavGuard />
              {children}
            </NextIntlClientProvider>
          </>
        ) : (
          <>
            <SimulatedClockBanner />
            <NextIntlClientProvider messages={messages}>
              <NavigationTracker />
              <PushRegistrar />
              {/* Questions live ouvertes : pop-up sur toutes les pages (questions bonus, 02/11/2026). */}
              <LiveQuestionPopup />
              <LocaleSync />
              {/* Invité « Je joue » : navigation grisée et pop-up d'inscription (10/11/2026). */}
              <GuestNavGuard />
              {/* Nouveaux joueurs de la campagne du Grand-Bornand : invitation à la ligue Grand Bo 2K26 (08/12/2026). */}
              <LeagueInvitePopup />
              {children}
            </NextIntlClientProvider>
          </>
        )}
        {/* Mesure d'audience Vercel Web Analytics (24/11/2026) : sans cookie, à activer dans le tableau de bord
            Vercel (onglet Analytics). Script servi par Vercel lui-même, il suit aussi les changements de page. */}
        {process.env.NODE_ENV === "production" && <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />}
      </body>
    </html>
  );
}
