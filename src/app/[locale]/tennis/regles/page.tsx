import { getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { TennisHeader } from "@/tennis/components/TennisHeader";

/** Règlement TennisPronos (docs/tennis/reglement-roland-garros.md), résumé en 5 langues. */
const SECTIONS = [
  { key: "principle", items: 2 },
  { key: "match", items: 4 },
  { key: "categories", items: 3 },
  { key: "coefficients", items: 3 },
  { key: "cards", items: 7 },
  { key: "winner", items: 2 },
  { key: "odds", items: 3 },
  { key: "hidden", items: 3 },
  { key: "special", items: 3 },
  { key: "tiebreak", items: 3 },
] as const;

export default async function TennisRulesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("TennisRules");
  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <TennisHeader backHref="/" />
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
