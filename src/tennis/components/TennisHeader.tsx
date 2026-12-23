import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { SportSwitchButton } from "@/components/SportSwitchButton";
import { getAuthUser } from "@/lib/supabase/server";
import { signInHref } from "@/lib/auth/nextPath";

/** En-tête de l'univers TennisPronos : marque, changement de sport et langue. */
export async function TennisHeader({ backHref }: { backHref?: string }) {
  const t = await getTranslations("Tennis");
  const {
    data: { user },
  } = await getAuthUser();
  const signedIn = !!user && !user.is_anonymous;
  const locale = await getLocale();
  return (
    <header className="flex items-center gap-3 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
      {backHref ? (
        <Link href={backHref} className="text-sm text-text-dim">
          ← {t("back")}
        </Link>
      ) : (
        <span className="text-xl font-extrabold">
          Tennis<span className="text-ice">Pronos</span>
        </span>
      )}
      <div className="ml-auto flex items-center gap-2">
        {/* Pas connecté : lien vers la connexion, qui ramène à l'accueil tennis (23/12/2026). */}
        {!signedIn && (
          <a href={`/${locale}${signInHref(`/${locale}`)}`} className="rounded-full bg-ice px-3 py-1 text-xs font-semibold text-on-ice">
            {t("signIn")}
          </a>
        )}
        <SportSwitchButton />
        <LocaleSwitcher />
      </div>
    </header>
  );
}
