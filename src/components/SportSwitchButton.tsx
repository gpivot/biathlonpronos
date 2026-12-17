import { getLocale, getTranslations } from "next-intl/server";
import { HUB_PATH } from "@/config/sport";

/**
 * Rond « changer de sport » (17/12/2026) : ouvre l'accueil LesBonsPronos. Commun à tous les
 * univers. Lien classique (pas de navigation côté client) : l'univers change entièrement.
 */
export async function SportSwitchButton() {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("Hub")]);
  return (
    <a
      href={`/${locale}${HUB_PATH}`}
      aria-label={t("switch")}
      title={t("switch")}
      className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-text-dim"
    >
      <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden>
        <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
        <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
        <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
        <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
      </svg>
    </a>
  );
}
