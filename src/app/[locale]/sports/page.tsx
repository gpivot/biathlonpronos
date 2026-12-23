import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LogoMark as BiathlonLogo } from "@/components/icons";
import { LogoMark as VeloLogo } from "@/velo/components/icons";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import type { Locale } from "@/i18n/routing";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { signInHref } from "@/lib/auth/nextPath";

// Bouton « Se connecter » ou « Connecté : pseudo » selon la session.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Hub" });
  return { title: t("title"), description: t("tagline") };
}

type Card = {
  key: "biathlon" | "velo" | "tennis" | "rugby" | "f1";
  brand: string;
  /** Couleurs propres à chaque univers (fixes : la page commune n'a pas de palette de sport). */
  accent: string;
  glow: string;
  logo?: React.ReactNode;
  emoji?: string;
  open: boolean;
};

const CARDS: Card[] = [
  {
    key: "biathlon",
    brand: "BiathlonPronos",
    accent: "oklch(0.8 0.12 200)",
    glow: "oklch(0.62 0.19 255 / 0.35)",
    logo: <BiathlonLogo className="h-9 w-9" />,
    open: true,
  },
  {
    key: "velo",
    brand: "VéloPronos",
    accent: "oklch(0.88 0.17 98)",
    glow: "oklch(0.58 0.12 55 / 0.4)",
    logo: <VeloLogo className="h-9 w-9" />,
    open: true,
  },
  // Orange terre battue (Guillaume, 17/12/2026).
  { key: "tennis", brand: "TennisPronos", accent: "oklch(0.68 0.16 45)", glow: "oklch(0.6 0.16 45 / 0.4)", emoji: "🎾", open: true },
  // Teintes vertes (pelouse).
  { key: "rugby", brand: "RugbyPronos", accent: "oklch(0.72 0.17 150)", glow: "oklch(0.5 0.14 150 / 0.4)", emoji: "🏉", open: true },
  // Noir et blanc (damier).
  { key: "f1", brand: "F1Pronos", accent: "oklch(0.98 0 0)", glow: "oklch(0.85 0 0 / 0.25)", emoji: "🏁", open: true },
];

/**
 * Accueil LesBonsPronos (17/12/2026) : une carte par sport. Un clic ouvre l'univers du sport
 * (`?sport=…`, mémorisé en cookie par le middleware) ; chargement complet de la page, chaque
 * univers ayant ses propres textes, couleurs et composants.
 */
export default async function SportsHubPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Hub");
  const {
    data: { user },
  } = await getAuthUser();
  const signedIn = !!user && !user.is_anonymous;
  let pseudo = "";
  if (signedIn) {
    const { data } = await createClient().from("profiles").select("pseudo").eq("id", user.id).maybeSingle();
    pseudo = (data as { pseudo?: string | null } | null)?.pseudo || user.email || "";
  }

  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 pb-10 pt-[max(1rem,env(safe-area-inset-top))]">
      <div className="flex items-center justify-between gap-3">
        {/* Connexion commune à tous les sports (23/12/2026) : on revient ici une fois connecté. */}
        {signedIn ? (
          <a href={`/${locale}/compte`} className="min-w-0 truncate text-sm text-text-dim">
            {t("signedIn", { pseudo })}
          </a>
        ) : (
          <a
            href={`/${locale}${signInHref(`/${locale}/sports`)}`}
            className="rounded-full bg-ice px-4 py-1.5 text-sm font-semibold text-on-ice"
          >
            {t("signIn")}
          </a>
        )}
        <LocaleSwitcher />
      </div>
      <header className="mt-6 text-center">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          LesBons<span className="text-ice">Pronos</span>
        </h1>
        <p className="mt-3 text-text-dim">{t("tagline")}</p>
      </header>

      <h2 className="mt-10 text-xs font-semibold uppercase tracking-[0.2em] text-text-dim">{t("choose")}</h2>
      <ul className="mt-4 grid gap-3">
        {CARDS.map((card) => {
          const body = (
            <div
              className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-border bg-card p-4"
              style={{ boxShadow: `inset 0 0 0 1px ${card.glow}` }}
            >
              <span
                aria-hidden
                className="pointer-events-none absolute -left-10 top-1/2 h-32 w-32 -translate-y-1/2 rounded-full blur-2xl"
                style={{ background: card.glow }}
              />
              <span
                className="relative flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full bg-bg text-2xl"
                style={{ color: card.accent }}
              >
                {card.logo ?? card.emoji}
              </span>
              <span className="relative min-w-0 flex-1">
                <span className="block text-lg font-bold" style={{ color: card.accent }}>
                  {card.brand}
                </span>
                <span className="block text-sm text-text-dim">{t(`${card.key}Text`)}</span>
              </span>
              <span
                className="relative flex-shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold"
                style={card.open ? { background: card.accent, color: "rgb(15 15 20)" } : undefined}
              >
                {card.open ? `${t("play")} →` : <span style={{ color: card.accent }}>{t("soon")}</span>}
              </span>
            </div>
          );
          return (
            <li key={card.key} className={card.open ? "" : "opacity-80"}>
              {card.open ? (
                // Lien classique (pas de navigation côté client) : l'univers se charge en entier.
                <a href={`/${locale}?sport=${card.key}`} aria-label={`${t(card.key)} — ${card.brand}`}>
                  {body}
                </a>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-6 text-center text-sm text-text-dim">{t("account")}</p>
    </main>
  );
}
