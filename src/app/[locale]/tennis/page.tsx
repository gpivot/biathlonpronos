import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { createClient } from "@/tennis/lib/supabase/server";
import { TennisHeader } from "@/tennis/components/TennisHeader";


// Tournois, résultats et pronos changent à tout moment : jamais de page figée au build.
export const dynamic = "force-dynamic";
/** Accueil TennisPronos : liste des tournois (17/12/2026, premier jalon de l'univers tennis). */
export default async function TennisHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const [t, format] = await Promise.all([getTranslations("Tennis"), getFormatter()]);
  const { data: tournaments } = await createClient()
    .from("tournaments")
    .select("id, name, starts_on, ends_on")
    .eq("is_visible", true)
    .order("starts_on", { ascending: false });

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <TennisHeader />
      <p className="text-text-dim">{t("tagline")}</p>
      <Link href="/classement" className="mt-4 flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3 font-semibold">
        🏆 {t("standings")}
        <span className="text-ice">→</span>
      </Link>
      <Link href="/regles" className="mt-2 flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3 font-semibold">
        📖 {t("rules")}
        <span className="text-ice">→</span>
      </Link>
      <h1 className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-text-dim">{t("tournaments")}</h1>
      <ul className="mt-3 flex flex-col gap-3">
        {(tournaments ?? []).map((tour) => (
          <li key={tour.id}>
            <Link
              href={`/tournois/${tour.id}`}
              className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4"
            >
              <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-ice/15 text-2xl">🎾</span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{tour.name}</span>
                <span className="block text-sm text-text-dim">
                  {format.dateTimeRange(new Date(`${tour.starts_on}T12:00:00Z`), new Date(`${tour.ends_on}T12:00:00Z`), {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </span>
              </span>
              <span className="rounded-full bg-ice px-3 py-1.5 text-sm font-semibold text-on-ice">{t("open")} →</span>
            </Link>
          </li>
        ))}
      </ul>
      {(tournaments ?? []).length === 0 && <p className="mt-6 text-center text-text-dim">{t("noTournament")}</p>}
    </main>
  );
}
