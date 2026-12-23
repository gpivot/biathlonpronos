import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { DISPLAY_TIME_ZONE } from "@/lib/displayTimeZone";
import { getAuthUser } from "@/lib/supabase/server";
import { getClock } from "@/lib/clock";
import { createClient } from "@/rugby/lib/supabase/server";
import { RugbyHeader } from "@/rugby/components/RugbyHeader";
import { MatchRow } from "@/rugby/components/MatchRow";
import { CompetitionPicker } from "@/rugby/components/CompetitionPicker";
import {
  COMPETITION_COLUMNS,
  competitionLockAt,
  flagFor,
  isCompetitionLocked,
  isMatchLocked,
  MATCH_COLUMNS,
  TEAM_COLUMNS,
  type Competition,
  type Match,
  type Team,
} from "@/rugby/lib/match";

export const dynamic = "force-dynamic";

/** Une compétition : prono du tournoi (vainqueur, équipe favorite) et matchs par journée. */
export default async function RugbyCompetitionPage({ params }: { params: Promise<{ locale: string; competitionId: string }> }) {
  const { locale, competitionId } = await params;
  setRequestLocale(locale as Locale);
  const [t, format] = await Promise.all([getTranslations("Rugby"), getFormatter()]);
  const supabase = createClient();
  const { data: compRow } = await supabase.from("competitions").select(COMPETITION_COLUMNS).eq("id", competitionId).maybeSingle();
  if (!compRow) notFound();
  const competition = compRow as Competition;

  const [{ data: matchRows }, { data: entryRows }, {
    data: { user },
  }, { now }] = await Promise.all([
    supabase.from("matches").select(MATCH_COLUMNS).eq("competition_id", competitionId).order("kickoff_at"),
    supabase.from("competition_teams").select(`odds, teams(${TEAM_COLUMNS})`).eq("competition_id", competitionId),
    getAuthUser(),
    getClock(),
  ]);
  const matches = (matchRows ?? []) as Match[];
  const entries = ((entryRows ?? []) as unknown as { odds: number; teams: Team }[]).filter((e) => e.teams).sort((a, b) => a.odds - b.odds);
  const { data: allTeams } = await supabase.from("teams").select(TEAM_COLUMNS);
  const teams = new Map(((allTeams ?? []) as Team[]).map((tm) => [tm.id, tm]));

  const matchIds = matches.map((m) => m.id);
  const [{ data: myPicks }, { data: myLedger }, { data: myComp }] = await Promise.all([
    user && matchIds.length ? supabase.from("predictions").select("match_id").eq("user_id", user.id).in("match_id", matchIds) : Promise.resolve({ data: [] }),
    user ? supabase.from("score_ledger").select("match_id, kind, points, detail").eq("user_id", user.id).eq("competition_id", competitionId) : Promise.resolve({ data: [] }),
    user
      ? supabase.from("competition_predictions").select("winner_team_id, favorite_team_id").eq("user_id", user.id).eq("competition_id", competitionId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const picked = new Set(((myPicks ?? []) as { match_id: string }[]).map((p) => p.match_id));
  const ledger = (myLedger ?? []) as { match_id: string | null; kind: string; points: number; detail: any }[];
  const pointsByMatch = new Map(ledger.filter((l) => l.match_id).map((l) => [l.match_id!, l.points]));
  const compLine = ledger.find((l) => l.kind === "competition");
  const total = ledger.reduce((s, l) => s + l.points, 0);

  const compLocked = isCompetitionLocked(matches, now);
  const lockAt = competitionLockAt(matches);
  const canPlay = !!user && !user.is_anonymous && !compLocked;
  const dateOpts = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: DISPLAY_TIME_ZONE } as const;

  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b);
  const pickedTeam = (id: string | null | undefined) => (id ? teams.get(id) : undefined);

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <RugbyHeader backHref="/" />
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-text-dim">{t("seasonLabel", { season: competition.season })}</p>
      <h1 className="mt-1 text-2xl font-extrabold">🏆 {competition.name}</h1>
      {user && total !== 0 && (
        <p className="mt-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
          {t("myTotal")} <span className="float-right font-bold text-gold">{t("points", { points: total })}</span>
        </p>
      )}

      <section className="mt-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold">{t("competitionPick")}</h2>
          {compLine && <span className="font-bold tabular-nums text-gold">{t("points", { points: compLine.points })}</span>}
        </div>
        <p className="mt-1 text-xs text-text-dim">
          {compLocked ? t("locked") : lockAt ? t("locksAt", { date: format.dateTime(new Date(lockAt), dateOpts) }) : t("notScheduled")}
        </p>
        {entries.length === 0 ? (
          <p className="mt-3 text-sm text-text-dim">{t("noTeams")}</p>
        ) : !compLocked ? (
          <div className="mt-3">
            <CompetitionPicker
              competitionId={competition.id}
              teams={entries.map((e) => ({ id: e.teams.id, name: e.teams.name, flag: flagFor(e.teams.country_code), odds: e.odds }))}
              initial={{ winner: myComp?.winner_team_id ?? null, favorite: myComp?.favorite_team_id ?? null }}
              canPlay={canPlay}
            />
          </div>
        ) : (
          <ul className="mt-3 flex flex-col gap-1 text-sm">
            <li className="flex justify-between gap-2">
              <span className="text-text-dim">{t("winnerPick")}</span>
              <span className="font-semibold">
                {pickedTeam(myComp?.winner_team_id) ? `${flagFor(pickedTeam(myComp?.winner_team_id)!.country_code)} ${pickedTeam(myComp?.winner_team_id)!.name}` : "—"}
              </span>
            </li>
            <li className="flex justify-between gap-2">
              <span className="text-text-dim">{t("favoritePick")}</span>
              <span className="font-semibold">
                {pickedTeam(myComp?.favorite_team_id) ? `${flagFor(pickedTeam(myComp?.favorite_team_id)!.country_code)} ${pickedTeam(myComp?.favorite_team_id)!.name}` : "—"}
                {compLine?.detail?.favoriteWins ? ` · ${t("favoriteWins", { wins: compLine.detail.favoriteWins, points: compLine.detail.favoritePoints })}` : ""}
              </span>
            </li>
          </ul>
        )}
      </section>

      {rounds.map((round) => {
        const rm = matches.filter((m) => m.round === round);
        return (
          <section key={round} className="mt-6">
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-text-dim">{rm[0]?.round_label || t("round", { round })}</h2>
            <ul className="mt-3 flex flex-col gap-2">
              {rm.map((m) => {
                const locked = isMatchLocked(m, now);
                const pts = pointsByMatch.get(m.id);
                const status = pts != null ? t("points", { points: pts }) : locked ? (picked.has(m.id) ? t("waiting") : t("noPickShort")) : picked.has(m.id) ? t("picked") : t("toPick");
                return (
                  <li key={m.id}>
                    <MatchRow
                      match={m}
                      home={teams.get(m.home_team_id)}
                      away={teams.get(m.away_team_id)}
                      when={format.dateTime(new Date(m.kickoff_at), dateOpts)}
                      status={user ? status : null}
                      highlight={!locked && !picked.has(m.id)}
                      perfectLabel={t("perfectBadge")}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {matches.length === 0 && <p className="mt-6 text-center text-text-dim">{t("noMatches")}</p>}
    </main>
  );
}
