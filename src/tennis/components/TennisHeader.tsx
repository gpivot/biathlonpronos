import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { SportSwitchButton } from "@/components/SportSwitchButton";

/** En-tête de l'univers TennisPronos : marque, changement de sport et langue. */
export async function TennisHeader({ backHref }: { backHref?: string }) {
  const t = await getTranslations("Tennis");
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
        <SportSwitchButton />
        <LocaleSwitcher />
      </div>
    </header>
  );
}
