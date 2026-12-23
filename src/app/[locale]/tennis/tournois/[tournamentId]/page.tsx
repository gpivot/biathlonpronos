import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { signInHref } from "@/lib/auth/nextPath";
import type { Locale } from "@/i18n/routing";
import { DISPLAY_TIME_ZONE } from "@/lib/displayTimeZone";
import { getAuthUser } from "@/lib/supabase/server";
import { getClock } from "@/lib/clock";
import { createClient } from "@/tennis/lib/supabase/server";
import { TennisHeader } from "@/tennis/components/TennisHeader";
import { CardPanel, type CardInfo } from "@/tennis/components/CardPanel";
import { createAdminClient } from "@/tennis/lib/supabase/server";
import { MatchPicker, type PickerMatch, type PickerPlayer } from "@/tennis/components/MatchPicker";
import { defaultRound, parseDrawParam, parseRoundParam, shortName, type EntryInfo, type MatchRow, type TennisPlayer } from "@/tennis/lib/draw";
import { ROUNDS, type Round } from "@/tennis/lib/scoring/rules";


// Tournois, résultats et pronos changent à tout moment : jamais de page figée au build.
export const dynamic = "force-dynamic";
/**
 * Tournoi TennisPronos : tableau messieurs ou dames, tour par tour. Tour ouvert : un choix par
 * match ; tour fermé : résultats, choix du joueur et points (grand livre tennis.score_ledger).
 */
export default async function TennisTournamentPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; tournamentId: string }>;
  searchParams: Promise<{ tableau?: string; tour?: string }>;
}) {
  const { locale, tournamentId } = await params;
  const sp = await searchParams;
  setRequestLocale(locale as Locale);
  const [t, format] = await Promise.all([getTranslations("Tennis"), getFormatter()]);
  const supabase = createClient();

  const { data: tournament } = await supabase.from("tournaments").select("id, name").eq("id", tournamentId).maybeSingle();
  if (!tournament) notFound();

  const draw = parseDrawParam(sp.tableau);
  const { data: rounds } = await supabase.from("rounds").select("round, locks_at").eq("tournament_id", tournamentId).eq("draw", draw);
  const { now } = await getClock();
  const round = parseRoundParam(sp.tour, defaultRound(rounds ?? [], now));
  const roundInfo = (rounds ?? []).find((r) => r.round === round);
  const locked = !roundInfo || new Date(roundInfo.locks_at).getTime() <= now.getTime();

  const [{ data: matchRows }, {
    data: { user },
  }] = await Promise.all([
    supabase
      .from("matches")
      .select("id, draw, round, position, player1_id, player2_id, starts_at, winner_id, sets1, sets2, outcome")
      .eq("tournament_id", tournamentId)
      .eq("draw", draw)
      .eq("round", round)
      .order("position"),
    getAuthUser(),
  ]);
  const matches = (matchRows ?? []) as MatchRow[];
  const playerIds = [...new Set(matches.flatMap((m) => [m.player1_id, m.player2_id]).filter((id): id is string => !!id))];

  const [{ data: players }, { data: entries }, { data: myPicks }, { data: myPoints }] = await Promise.all([
    playerIds.length ? supabase.from("players").select("id, first_name, last_name, nation_code").in("id", playerIds) : Promise.resolve({ data: [] }),
    playerIds.length
      ? supabase.from("entries").select("player_id, seed, entry_type, odds").eq("tournament_id", tournamentId).in("player_id", playerIds)
      : Promise.resolve({ data: [] }),
    user && matches.length
      ? supabase.from("match_predictions").select("match_id, picked_id").eq("user_id", user.id).in("match_id", matches.map((m) => m.id))
      : Promise.resolve({ data: [] }),
    user && matches.length
      ? supabase.from("score_ledger").select("match_id, points").eq("user_id", user.id).in("match_id", matches.map((m) => m.id))
      : Promise.resolve({ data: [] }),
  ]);
  const playerById = new Map(((players ?? []) as TennisPlayer[]).map((p) => [p.id, p]));
  const entryById = new Map(((entries ?? []) as (EntryInfo & { player_id: string })[]).map((e) => [e.player_id, e]));
  const pickByMatch = new Map(((myPicks ?? []) as { match_id: string; picked_id: string }[]).map((p) => [p.match_id, p.picked_id]));
  const pointsByMatch = new Map(((myPoints ?? []) as { match_id: string; points: number }[]).map((p) => [p.match_id, p.points]));

  // Carte gagnée au tour précédent (les deux tableaux réunis), jouable sur ce tour.
  let card: CardInfo | null = null;
  let cardTargets: Array<{ id: string; pseudo: string }> = [];
  if (user && !user.is_anonymous && round > 1) {
    const { data: c } = await supabase
      .from("cards")
      .select("id, card_type, earned_round, played_match_id, target_user_id")
      .eq("user_id", user.id)
      .eq("tournament_id", tournamentId)
      .eq("earned_round", round - 1)
      .maybeSingle();
    if (c) {
      let playedLabel: string | null = null;
      if (c.played_match_id) {
        const { data: pm } = await supabase
          .from("matches")
          .select("draw, p1:players!matches_player1_id_fkey(first_name, last_name), p2:players!matches_player2_id_fkey(first_name, last_name)")
          .eq("id", c.played_match_id)
          .maybeSingle();
        if (pm) playedLabel = `${shortName((pm as any).p1)} – ${shortName((pm as any).p2)} (${pm.draw === "M" ? t("men") : t("women")})`;
      }
      card = { id: c.id, type: c.card_type, earnedRound: c.earned_round, playedMatchId: c.played_match_id, targetUserId: c.target_user_id, playedLabel };
      if (c.card_type === "sabotage") {
        const { data: members } = await createAdminClient().schema("public").from("player_sports").select("user_id, profiles(pseudo)").eq("sport", "tennis").neq("user_id", user.id).limit(1000);
        cardTargets = ((members ?? []) as any[])
          .map((m) => ({ id: m.user_id as string, pseudo: (m.profiles?.pseudo as string) ?? "—" }))
          .sort((a, b) => a.pseudo.localeCompare(b.pseudo));
      }
    }
  }

  const toPicker = (id: string | null): PickerPlayer | null => {
    if (!id) return null;
    const p = playerById.get(id);
    return { id, name: p ? `${p.first_name} ${p.last_name}` : "?", nation: p?.nation_code ?? null, seed: entryById.get(id)?.seed ?? null };
  };
  const canPlay = !!user && !user.is_anonymous && !locked;
  const tabHref = (d: string, r: Round) => `/tournois/${tournamentId}?tableau=${d}&tour=${r}`;

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <TennisHeader backHref="/" />
      <h1 className="text-2xl font-extrabold">{tournament.name}</h1>
      <Link
        href={`/tournois/${tournamentId}/pronos`}
        className="mt-3 flex items-center justify-between rounded-2xl border border-gold/50 bg-card px-4 py-3 text-sm font-semibold"
      >
        🏆 {t("tournamentPicks")}
        <span className="text-gold">→</span>
      </Link>

      <nav className="mt-4 grid grid-cols-2 gap-2">
        {(["M", "W"] as const).map((d) => (
          <Link
            key={d}
            href={tabHref(d, round)}
            className={`rounded-xl py-2 text-center text-sm font-semibold ${d === draw ? "bg-ice text-on-ice" : "bg-card text-text-dim"}`}
          >
            {d === "M" ? t("men") : t("women")}
          </Link>
        ))}
      </nav>
      <nav className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {ROUNDS.map((r) => (
          <Link
            key={r}
            href={tabHref(draw, r)}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${r === round ? "bg-gold text-on-gold font-semibold" : "bg-card text-text-dim"}`}
          >
            {t(`round${r}`)}
          </Link>
        ))}
      </nav>

      <p className="mt-4 text-sm text-text-dim">
        {!roundInfo
          ? t("notScheduled")
          : locked
            ? t("locked")
            : t("locksAt", {
                date: format.dateTime(new Date(roundInfo.locks_at), { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: DISPLAY_TIME_ZONE }),
              })}
      </p>
      {!user && !locked && (
        <Link href={signInHref(`/${locale}/tournois/${tournamentId}`)} className="mt-3 block rounded-xl bg-ice py-3 text-center font-bold text-on-ice">
          {t("signInToPlay")}
        </Link>
      )}

      {card && (
        <div className="mt-4">
          <CardPanel
            card={card}
            canPlay={!locked}
            matches={matches
              .filter((m) => m.player1_id && m.player2_id)
              .map((m) => ({
                id: m.id,
                label: `${shortName(playerById.get(m.player1_id!))} – ${shortName(playerById.get(m.player2_id!))}`,
                picked: pickByMatch.has(m.id),
              }))}
            targets={cardTargets}
          />
        </div>
      )}

      <div className="mt-4">
        {matches.length === 0 ? (
          <p className="text-center text-text-dim">{t("noMatch")}</p>
        ) : !locked ? (
          <MatchPicker
            tournamentId={tournamentId}
            canPlay={canPlay}
            matches={matches.map<PickerMatch>((m) => ({
              id: m.id,
              player1: toPicker(m.player1_id),
              player2: toPicker(m.player2_id),
              pickedId: pickByMatch.get(m.id) ?? null,
            }))}
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {matches.map((m) => {
              const picked = pickByMatch.get(m.id);
              const points = pointsByMatch.get(m.id);
              return (
                <li key={m.id} className="rounded-2xl border border-border bg-card p-3 text-sm">
                  {[
                    [m.player1_id, m.sets1],
                    [m.player2_id, m.sets2],
                  ].map(([id, sets], i) => (
                    <div key={i} className="flex items-center gap-2 py-0.5">
                      <span className={`flex-1 truncate ${m.winner_id && m.winner_id === id ? "font-bold" : ""}`}>
                        {id ? shortName(playerById.get(id as string)) : t("toDecide")}
                        {id && entryById.get(id as string)?.seed ? (
                          <span className="ml-1 text-xs text-text-dim">({entryById.get(id as string)?.seed})</span>
                        ) : null}
                        {picked && picked === id ? <span className="ml-2 rounded bg-ice/20 px-1.5 text-xs text-ice">{t("picked")}</span> : null}
                      </span>
                      <span className="w-5 text-right tabular-nums">{m.winner_id ? (sets ?? "") : ""}</span>
                    </div>
                  ))}
                  <div className="mt-1 flex justify-between text-xs text-text-dim">
                    <span>{m.outcome === "walkover" ? t("walkover") : m.outcome === "retired" ? t("retired") : picked ? "" : t("noPick")}</span>
                    {points != null && <span className="font-semibold text-gold">{t("points", { points })}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
