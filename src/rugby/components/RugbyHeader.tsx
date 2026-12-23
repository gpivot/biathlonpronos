import { getLocale, getTranslations } from "next-intl/server";
import { signInHref } from "@/lib/auth/nextPath";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { SportSwitchButton } from "@/components/SportSwitchButton";
import { getAuthUser } from "@/lib/supabase/server";

/** En-tête de l'univers RugbyPronos : marque, changement de sport et langue. */
export async function RugbyHeader({ backHref }: { backHref?: string }) {
  const [t, locale, {
    data: { user },
  }] = await Promise.all([getTranslations("Rugby"), getLocale(), getAuthUser()]);
  return (
    <header className="flex items-center gap-3 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
      {backHref ? (
        <Link href={backHref} className="text-sm text-text-dim">
          ← {t("back")}
        </Link>
      ) : (
        <span className="flex items-center gap-2 text-xl font-extrabold">
          <span aria-hidden>🏉</span>
          <span>
            Rugby<span className="text-ice">Pronos</span>
          </span>
        </span>
      )}
      <div className="ml-auto flex items-center gap-2">
        {/* Compte commun à tous les sports : pas connecté, lien vers la page de connexion commune. */}
        {(!user || user.is_anonymous) && (
          <Link href={signInHref(`/${locale}`)} className="rounded-full bg-ice px-3 py-1.5 text-xs font-bold text-on-ice">
            {t("signIn")}
          </Link>
        )}
        <SportSwitchButton />
        <LocaleSwitcher />
      </div>
    </header>
  );
}
