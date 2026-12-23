import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { DISPLAY_TIME_ZONE } from "@/lib/displayTimeZone";
import { getAuthUser } from "@/lib/supabase/server";
import { getClock } from "@/lib/clock";
import { createClient } from "@/rugby/lib/supabase/server";
import { RugbyHeader } from "@/rugby/components/RugbyHeader";
import { MatchRow } from "@/rugby/components/MatchRow";
import { COMPETITION_COLUMNS, isMatchLocked, MATCH_COLUMNS, TEAM_COLUMNS, type Competition, type Match, type Team } from "@/rugby/lib/match";

// Matchs, scores et pronos changent à tout moment : jamais de page figée au build.
export const dynamic = "force-dynamic";

/** Accueil RugbyPronos : prochains matchs ouverts, puis les compétitions. */
export default async function RugbyHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const [t, format] = await Promise.all([getTranslations("Rugby"), getFormatter()]);
  const supabase = createClient();
  const [{ data: compRows }, {
    data: { user },
  }, { now }] = await Promise.all([
    supabase.from("competitions").select(COMPETITION_COLUMNS).eq("is_visible", true).order("season", { ascending: false }).order("name"),
    getAuthUser(),
    getClock(),
  ]);
  const competitions = (compRows ?? []) as Competition[];
  const ids = competitions.map((c) => c.id);
  const [{ data: matchRows }, { data: teamRows }] = await Promise.all([
    ids.length ? supabase.from("matches").select(MATCH_COLUMNS).in("competition_id", ids).order("kickoff_at") : Promise.resolve({ data: [] }),
    supabase.from("teams").select(TEAM_COLUMNS),
  ]);
  const matches = (matchRows ?? []) as Match[];
  const teams = new Map(((teamRows ?? []) as Team[]).map((tm) => [tm.id, tm]));
  const upcoming = matches.filter((m) => !isMatchLocked(m, now)).slice(0, 4);

  const { data: myPicks } =
    user && upcoming.length
      ? await supabase.from("predictions").select("match_id").eq("user_id", user.id).in("match_id", upcoming.map((m) => m.id))
      : { data: [] };
  const picked = new Set(((myPicks ?? []) as { match_id: string }[]).map((p) => p.match_id));

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <RugbyHeader />
      <p className="text-text-dim">{t("tagline")}</p>

      {upcoming.length > 0 && (
        <>
          <h1 className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-ice">{t("nextMatches")}</h1>
          <ul className="mt-3 flex flex-col gap-2">
            {upcoming.map((m) => (
              <li key={m.id}>
                <MatchRow
                  match={m}
                  home={teams.get(m.home_team_id)}
                  away={teams.get(m.away_team_id)}
                  when={format.dateTime(new Date(m.kickoff_at), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: DISPLAY_TIME_ZONE })}
                  status={picked.has(m.id) ? t("picked") : t("toPick")}
                  highlight={!picked.has(m.id)}
                  perfectLabel={t("perfectBadge")}
                />
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-8 text-xs font-semibold uppercase tracking-[0.2em] text-text-dim">{t("competitions")}</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {competitions.map((c) => {
          const cm = matches.filter((m) => m.competition_id === c.id);
          const played = cm.filter((m) => isMatchLocked(m, now)).length;
          return (
            <li key={c.id}>
              <Link href={`/competition/${c.id}`} className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                <span className="text-2xl" aria-hidden>
                  🏆
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block text-xs text-text-dim">{t("matchesPlayed", { played, total: cm.length })}</span>
                </span>
                <span className="text-text-dim">→</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {competitions.length === 0 && <p className="mt-6 text-center text-text-dim">{t("noCompetition")}</p>}
    </main>
  );
}
