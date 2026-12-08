import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { createClient, getAuthUser } from "@/lib/supabase/server";
import { BottomNav } from "@/components/BottomNav";
import { getLeaderboard } from "@/lib/leaderboard";
import { getClock } from "@/lib/clock";
import { getPlayerBadges, type PlayerBadges } from "@/lib/playerBadges";
import { getRacesStandings, getStandingsStages, isStageOngoing } from "@/lib/standings";
import { PlayerBadgesRow } from "@/components/PlayerBadgesRow";
import { getLeagueStart, getLeagueStartTotals, stagesFromLeagueStart, type LeagueStart } from "@/lib/leagueStart";
import { CopyInviteButton } from "./CopyInviteButton";

export const dynamic = "force-dynamic";

export default async function LeagueDetailPage({ params }: { params: Promise<{ leagueId: string }> }) {
  const { leagueId } = await params;
  const supabase = createClient();
  const t = await getTranslations("Ligues");

  const { data: league } = await supabase.from("leagues").select("*").eq("id", leagueId).single();
  if (!league) notFound();

  const {
    data: { user },
  } = await getAuthUser();

  const { data: memberships } = await supabase
    .from("league_memberships")
    .select("user_id, profiles(pseudo)")
    .eq("league_id", leagueId);

  const isMember = !!user && (memberships ?? []).some((m) => m.user_id === user.id);

  let leaderboard: { userId: string; pseudo: string; points: number }[] = [];
  let badges = new Map<string, PlayerBadges>();
  let ongoingStageLeaders = new Set<string>();
  let leagueStart: LeagueStart | null = null;
  if (isMember && memberships && memberships.length > 0) {
    const memberIds = memberships.map((m) => m.user_id);
    const pseudoByUserId = new Map(memberships.map((m: any) => [m.user_id, m.profiles?.pseudo ?? "?"]));

    // Même total que le classement général (jokers de fin de saison compris une fois appliqués).
    const { now } = await getClock();
    leagueStart = await getLeagueStart(supabase, leagueId);
    const [general, leagueBadges, allStages] = await Promise.all([
      // Ligue avec une étape de départ : ses propres totaux, à partir de cette étape.
      leagueStart ? Promise.resolve([]) : getLeaderboard(supabase, league.season_id),
      // Dossards rouges de la ligue : mêmes règles que le Classement, entre membres seulement.
      getPlayerBadges(supabase, league.season_id, now, memberIds),
      getStandingsStages(supabase, league.season_id, now),
    ]);
    badges = leagueBadges;
    const stages = stagesFromLeagueStart(allStages, leagueStart);
    const ongoingStage = stages.find((s) => s.countsInStandings !== false && isStageOngoing(s));
    if (ongoingStage) {
      const members = memberIds.map((userId) => ({ userId, pseudo: pseudoByUserId.get(userId) ?? "?" }));
      const rows = await getRacesStandings(supabase, ongoingStage.races, members, false);
      ongoingStageLeaders = new Set(rows.filter((r) => r.rank === 1 && r.points > 0).map((r) => r.userId));
    }
    const totals = leagueStart
      ? await getLeagueStartTotals(supabase, leagueId)
      : new Map(general.map((row) => [row.userId, row.points]));

    leaderboard = memberIds
      .map((userId) => ({ userId, pseudo: pseudoByUserId.get(userId) ?? "?", points: totals.get(userId) ?? 0 }))
      .sort((a, b) => b.points - a.points);
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <div className="flex flex-1 flex-col gap-4 overflow-auto px-5 pb-3 pt-6">
        <Link href="/ligues" className="text-xs text-text-dim underline">
          {t("backToList")}
        </Link>
        <div className="font-display text-lg font-bold">{league.name}</div>

        {!isMember ? (
          <div className="rounded-2xl border border-dashed border-border p-5 text-[13px] text-text-dim">
            {t("notAMember")}
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-4 py-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-text-dim">{t("inviteCodeLabel")}</span>
                <span className="font-display text-base font-bold tracking-widest text-ice">
                  {league.invite_code}
                </span>
              </div>
              <CopyInviteButton leagueName={league.name} code={league.invite_code} />
            </div>

            {leagueStart && (
              <div className="-mt-1 px-1 text-[12px] text-text-dim">
                {t("startStageInfo", { location: leagueStart.location })}
              </div>
            )}

            <div className="flex flex-col gap-2">
              {leaderboard.map((row, index) => (
                <div
                  key={row.userId}
                  className="flex items-center gap-3.5 rounded-2xl border border-border bg-card px-4 py-3.5"
                >
                  <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-ice-soft font-display text-sm font-bold text-ice">
                    {index + 1}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="max-w-full truncate text-sm font-semibold">{row.pseudo}</span>
                      <PlayerBadgesRow
                        badges={badges.get(row.userId)}
                        leader={index === 0 && row.points > 0}
                        stageLeader={ongoingStageLeaders.has(row.userId)}
                        part="main"
                      />
                    </div>
                    <PlayerBadgesRow badges={badges.get(row.userId)} part="extra" />
                  </div>
                  <div className="font-display text-sm font-bold text-ice">{row.points} pts</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <BottomNav active="/ligues" />
    </div>
  );
}
