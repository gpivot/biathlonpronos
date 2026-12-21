import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { F1Header } from "@/f1/components/F1Header";

// Textes de l'univers F1 choisis par le middleware (en-tête x-sport) : jamais de page figée au build.
export const dynamic = "force-dynamic";

/** Règlement F1Pronos (docs/f1/reglement.md), résumé en 5 langues. */
const SECTIONS = [
  { key: "principle", items: 3 },
  { key: "race", items: 4 },
  { key: "grid", items: 3 },
  { key: "pole", items: 3 },
  { key: "sprint", items: 3 },
  { key: "special", items: 3 },
] as const;

export default async function F1RulesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("F1Rules");
  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <F1Header backHref="/" />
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
