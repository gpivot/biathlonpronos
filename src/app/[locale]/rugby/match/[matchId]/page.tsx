import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { DISPLAY_TIME_ZONE } from "@/lib/displayTimeZone";
import { getAuthUser } from "@/lib/supabase/server";
import { getClock } from "@/lib/clock";
import { createClient } from "@/rugby/lib/supabase/server";
import { RugbyHeader } from "@/rugby/components/RugbyHeader";
import { MatchPicker, type PickerOutcome, type PickerPlayer } from "@/rugby/components/MatchPicker";
import { CONFIG, flagFor, hasScore, isMatchLocked, MATCH_COLUMNS, playerName, TEAM_COLUMNS, type Match, type Team } from "@/rugby/lib/match";
import { bandRange, outcomeOf, outcomesFor, sanitizeOdds, type Outcome } from "@/teamsport/lib/scoring";

export const dynamic = "force-dynamic";

interface MatchPlayerInfo {
  player_id: string;
  team_id: string;
  odds: number;
  points_scored: number | null;
  players: { first_name: string; last_name: string; position: string | null } | null;
}

/**
 * Un match : avant le coup d'envoi, le prono (issue, joueur du match, score parfait) ; après, son
 * prono, le score, ses points et la répartition des pronos de tous les joueurs.
 */
export default async function RugbyMatchPage({ params }: { params: Promise<{ locale: string; matchId: string }> }) {
  const { locale, matchId } = await params;
  setRequestLocale(locale as Locale);
  const [t, format] = await Promise.all([getTranslations("Rugby"), getFormatter()]);
  const supabase = createClient();
  const { data: row } = await supabase.from("matches").select(MATCH_COLUMNS).eq("id", matchId).maybeSingle();
  if (!row) notFound();
  const match = { ...(row as Match), odds: sanitizeOdds((row as Match).odds) };

  const [{ data: teamRows }, { data: mpRows }, { data: comp }, {
    data: { user },
  }, { now }] = await Promise.all([
    supabase.from("teams").select(TEAM_COLUMNS).in("id", [match.home_team_id, match.away_team_id]),
    supabase.from("match_players").select("player_id, team_id, odds, points_scored, players(first_name, last_name, position)").eq("match_id", matchId),
    supabase.from("competitions").select("id, name").eq("id", match.competition_id).maybeSingle(),
    getAuthUser(),
    getClock(),
  ]);
  const teams = new Map(((teamRows ?? []) as Team[]).map((tm) => [tm.id, tm]));
  const home = teams.get(match.home_team_id);
  const away = teams.get(match.away_team_id);
  const players = (mpRows ?? []) as unknown as MatchPlayerInfo[];
  const locked = isMatchLocked(match, now);

  const [{ data: mine }, { data: myLedger }] = await Promise.all([
    user ? supabase.from("predictions").select("outcome, player_id, winner_score").eq("match_id", matchId).eq("user_id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    user ? supabase.from("score_ledger").select("points, detail").eq("match_id", matchId).eq("user_id", user.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const outcomes: PickerOutcome[] = outcomesFor(CONFIG)
    .filter((o) => match.odds[o] != null)
    .map((o) => {
      const band = o === "D" ? 0 : Number(o[1]);
      const r = band ? bandRange(band, CONFIG) : { min: 0, max: 0 };
      return { outcome: o, band, min: r.min, max: r.max, odds: match.odds[o]! };
    });
  const pickerPlayers: PickerPlayer[] = players
    .map((p) => ({
      id: p.player_id,
      name: playerName(p.players),
      position: p.players?.position ?? null,
      side: (p.team_id === match.home_team_id ? "H" : "A") as "H" | "A",
      odds: p.odds,
    }))
    .sort((a, b) => a.odds - b.odds || a.name.localeCompare(b.name));

  const teamName = (s: "H" | "A") => (s === "H" ? home?.name : away?.name) ?? "?";
  const outcomeLabel = (o: Outcome) => {
    if (o === "D") return t("draw");
    const r = bandRange(Number(o[1]), CONFIG);
    return `${teamName(o[0] as "H" | "A")} · ${r.max == null ? t("bandOpen", { min: r.min }) : t("band", { min: r.min, max: r.max })}`;
  };
  const dateOpts = { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: DISPLAY_TIME_ZONE } as const;
  const scored = hasScore(match);
  const actual = scored ? outcomeOf(match.home_score!, match.away_score!, CONFIG) : null;

  // Répartition des pronos (visible une fois les pronos fermés : règle d'accès de la base).
  const { data: allPicks } = locked ? await supabase.from("predictions").select("outcome").eq("match_id", matchId) : { data: [] };
  const counts = new Map<string, number>();
  for (const p of (allPicks ?? []) as { outcome: string }[]) counts.set(p.outcome, (counts.get(p.outcome) ?? 0) + 1);
  const nbPicks = (allPicks ?? []).length;
  const minePlayer = mine?.player_id ? players.find((p) => p.player_id === mine.player_id) : undefined;

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <RugbyHeader backHref={`/competition/${match.competition_id}`} />
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-text-dim">
        {comp?.name} · {match.round_label || t("round", { round: match.round })}
      </p>
      <section className="mt-3 rounded-2xl border border-border bg-card p-4">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
          <span className="flex flex-col items-center gap-1 font-bold">
            <span className="text-4xl" aria-hidden>
              {flagFor(home?.country_code)}
            </span>
            {home?.name}
          </span>
          <span className="text-3xl font-extrabold tabular-nums">{scored ? `${match.home_score} – ${match.away_score}` : t("vs")}</span>
          <span className="flex flex-col items-center gap-1 font-bold">
            <span className="text-4xl" aria-hidden>
              {flagFor(away?.country_code)}
            </span>
            {away?.name}
          </span>
        </div>
        <p className="mt-3 text-center text-sm text-text-dim">
          {format.dateTime(new Date(match.kickoff_at), dateOpts)}
          {match.venue ? ` · ${match.venue}` : ""}
        </p>
        <p className="mt-1 text-center text-xs font-semibold text-ice">{locked ? t("locked") : t("locksAtKickoff")}</p>
        {match.perfect_score && <p className="mt-2 text-center text-xs font-bold uppercase text-gold">⭐ {t("perfectMatch")}</p>}
      </section>

      {!locked ? (
        outcomes.length === 0 ? (
          <p className="mt-6 text-center text-text-dim">{t("noOdds")}</p>
        ) : (
          <div className="mt-4">
            {!user && <p className="mb-3 rounded-xl bg-card p-3 text-center text-sm">{t("signInToPlay")}</p>}
            <MatchPicker
              matchId={match.id}
              home={{ name: home?.name ?? "?", flag: flagFor(home?.country_code) }}
              away={{ name: away?.name ?? "?", flag: flagFor(away?.country_code) }}
              outcomes={outcomes}
              players={pickerPlayers}
              perfectScore={match.perfect_score}
              initial={{ outcome: (mine?.outcome as Outcome) ?? null, playerId: mine?.player_id ?? null, winnerScore: mine?.winner_score ?? null }}
              canPlay={!!user && !user.is_anonymous}
            />
          </div>
        )
      ) : (
        <>
          <section className="mt-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">{t("myPick")}</h2>
              {myLedger && <span className="font-bold tabular-nums text-gold">{t("points", { points: myLedger.points })}</span>}
            </div>
            {!mine ? (
              <p className="mt-2 text-sm text-text-dim">{t("noPick")}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                <li className="flex items-center justify-between gap-2">
                  <span>
                    {outcomeLabel(mine.outcome as Outcome)} <span className="text-xs text-text-dim">({t("odds", { odds: match.odds[mine.outcome as Outcome] ?? "?" })})</span>
                  </span>
                  {myLedger && (
                    <span className="tabular-nums">
                      {myLedger.detail?.hit === "near" ? `${t("near")} · ` : ""}
                      {myLedger.detail?.outcomePoints ?? 0}
                    </span>
                  )}
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>
                    {minePlayer ? playerName(minePlayer.players) : t("noPlayerPick")}
                    {minePlayer && (
                      <span className="text-xs text-text-dim">
                        {" "}
                        ({t("odds", { odds: minePlayer.odds })}
                        {minePlayer.points_scored != null ? ` · ${t("scoredPoints", { points: minePlayer.points_scored })}` : ""})
                      </span>
                    )}
                  </span>
                  {myLedger && <span className="tabular-nums">{myLedger.detail?.playerPoints ?? 0}</span>}
                </li>
                {match.perfect_score && (
                  <li className="flex items-center justify-between gap-2">
                    <span>
                      ⭐ {t("perfectGuess", { score: mine.winner_score ?? "—" })}
                    </span>
                    {myLedger && <span className="tabular-nums">{myLedger.detail?.perfectPoints ?? 0}</span>}
                  </li>
                )}
              </ul>
            )}
          </section>

          {actual && (
            <p className="mt-3 rounded-xl bg-ice/15 px-4 py-2 text-center text-sm font-semibold">
              {t("result")} : {outcomeLabel(actual)} ({t("odds", { odds: match.odds[actual] ?? "?" })})
            </p>
          )}

          {nbPicks > 0 && (
            <section className="mt-4 rounded-2xl border border-border bg-card p-4">
              <h2 className="font-bold">{t("distribution", { count: nbPicks })}</h2>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {outcomesFor(CONFIG).map((o) => {
                  const n = counts.get(o) ?? 0;
                  const pct = Math.round((100 * n) / nbPicks);
                  return (
                    <li key={o} className={`relative overflow-hidden rounded-lg px-3 py-1.5 ${o === actual ? "font-semibold" : ""}`}>
                      <span className="absolute inset-y-0 left-0 bg-ice/20" style={{ width: `${pct}%` }} aria-hidden />
                      <span className="relative flex justify-between gap-2">
                        <span className="truncate">{outcomeLabel(o)}</span>
                        <span className="tabular-nums text-text-dim">{pct} %</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {players.some((p) => (p.points_scored ?? 0) > 0) && (
            <section className="mt-4 rounded-2xl border border-border bg-card p-4">
              <h2 className="font-bold">{t("scorers")}</h2>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {players
                  .filter((p) => (p.points_scored ?? 0) > 0)
                  .sort((a, b) => (b.points_scored ?? 0) * b.odds - (a.points_scored ?? 0) * a.odds)
                  .map((p) => (
                    <li key={p.player_id} className={`flex justify-between gap-2 ${p.player_id === mine?.player_id ? "font-semibold text-ice" : ""}`}>
                      <span className="truncate">
                        {flagFor(teams.get(p.team_id)?.country_code)} {playerName(p.players)}{" "}
                        <span className="text-xs text-text-dim">{t("scoredPoints", { points: p.points_scored ?? 0 })}</span>
                      </span>
                      <span className="tabular-nums text-gold">{(p.points_scored ?? 0) * p.odds}</span>
                    </li>
                  ))}
              </ul>
            </section>
          )}
          {!scored && <p className="mt-4 text-center text-sm text-text-dim">{t("resultsPending")}</p>}
        </>
      )}
    </main>
  );
}
