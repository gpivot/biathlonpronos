import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { RugbyHeader } from "@/rugby/components/RugbyHeader";

// Textes de l'univers rugby choisis par le middleware (en-tête x-sport) : jamais de page figée au build.
export const dynamic = "force-dynamic";

/** Règlement RugbyPronos (docs/rugby/reglement.md), résumé en 5 langues. */
const SECTIONS = [
  { key: "principle", items: 3 },
  { key: "outcome", items: 4 },
  { key: "player", items: 3 },
  { key: "perfect", items: 3 },
  { key: "competition", items: 3 },
  { key: "special", items: 3 },
] as const;

export default async function RugbyRulesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("RugbyRules");
  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <RugbyHeader backHref="/" />
      <h1 className="text-2xl font-extrabold">{t("title")}</h1>
      <p className="mt-2 text-text-dim">{t("intro")}</p>
      <div className="mt-6 flex flex-col gap-4">
        {SECTIONS.map(({ key, items }) => (
          <section key={key} className="rounded-2xl border border-border bg-card p-4">
            <h2 className="font-bold text-ice">{t(`${key}.title`)}</h2>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm">
              {Array.from({ length: items }, (_, i) => (
                <li key={i}>{t(`${key}.${i + 1}`)}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
