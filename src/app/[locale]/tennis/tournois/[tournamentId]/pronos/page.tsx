import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { signInHref } from "@/lib/auth/nextPath";
import type { Locale } from "@/i18n/routing";
import { getAuthUser } from "@/lib/supabase/server";
import { getClock } from "@/lib/clock";
import { DISPLAY_TIME_ZONE } from "@/lib/displayTimeZone";
import { createClient } from "@/tennis/lib/supabase/server";
import { TennisHeader } from "@/tennis/components/TennisHeader";
import { TournamentPicksForm, type PickOption } from "@/tennis/components/TournamentPicksForm";
import type { TournamentPicksInput } from "../actions";

export const dynamic = "force-dynamic";

const SOURCES = ["winner", "odds", "pepite", "geant", "nation"] as const;

/** Pronos du tournoi : vainqueur, 3 joueurs à cotes, Pépite, Géant (par tableau) et nation favorite. */
export default async function TennisTournamentPicksPage({ params }: { params: Promise<{ locale: string; tournamentId: string }> }) {
  const { locale, tournamentId } = await params;
  setRequestLocale(locale as Locale);
  const [t, format] = await Promise.all([getTranslations("Tennis"), getFormatter()]);
  const supabase = createClient();
  const { data: tournament } = await supabase.from("tournaments").select("id, name, picks_lock_at").eq("id", tournamentId).maybeSingle();
  if (!tournament) notFound();

  const [{ now }, { data: { user } }, { data: entries }] = await Promise.all([
    getClock(),
    getAuthUser(),
    supabase.from("entries").select("player_id, draw, seed, odds, players(first_name, last_name, nation_code, nations(name))").eq("tournament_id", tournamentId),
  ]);
  const locked = !tournament.picks_lock_at || new Date(tournament.picks_lock_at).getTime() <= now.getTime();
  const options: Record<"M" | "W", PickOption[]> = { M: [], W: [] };
  const nationNames = new Map<string, string>();
  for (const e of (entries ?? []) as any[]) {
    const p = e.players;
    options[e.draw as "M" | "W"].push({ id: e.player_id, label: `${p?.first_name ?? ""} ${p?.last_name ?? ""}`.trim(), seed: e.seed, odds: e.odds });
    if (p?.nation_code) nationNames.set(p.nation_code, p.nations?.name ?? p.nation_code);
  }
  for (const d of ["M", "W"] as const) options[d].sort((a, b) => (a.seed ?? 99) - (b.seed ?? 99) || a.label.localeCompare(b.label));
  const nations = [...nationNames].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name));

  const initial: TournamentPicksInput = {
    draws: { M: { winner: null, odds: [null, null, null], pepite: null, geant: null }, W: { winner: null, odds: [null, null, null], pepite: null, geant: null } },
    nation: null,
  };
  const pointsBySource = new Map<string, number>();
  if (user) {
    const [{ data: mine }, { data: nation }, { data: ledger }] = await Promise.all([
      supabase.from("tournament_predictions").select("draw, kind, slot, player_id").eq("user_id", user.id).eq("tournament_id", tournamentId),
      supabase.from("nation_picks").select("nation_code").eq("user_id", user.id).eq("tournament_id", tournamentId).maybeSingle(),
      supabase.from("score_ledger").select("source, points").eq("user_id", user.id).eq("tournament_id", tournamentId).neq("source", "match"),
    ]);
    for (const p of mine ?? []) {
      const d = initial.draws[p.draw as "M" | "W"];
      if (p.kind === "odds") d.odds[p.slot - 1] = p.player_id;
      else d[p.kind as "winner" | "pepite" | "geant"] = p.player_id;
    }
    initial.nation = nation?.nation_code ?? null;
    for (const l of ledger ?? []) pointsBySource.set(l.source, (pointsBySource.get(l.source) ?? 0) + l.points);
  }
  const canPlay = !!user && !user.is_anonymous && !locked;

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <TennisHeader backHref={`/tournois/${tournamentId}`} />
      <h1 className="text-2xl font-extrabold">{t("tournamentPicks")}</h1>
      <p className="mt-1 text-sm text-text-dim">{tournament.name}</p>
      <p className="mt-2 text-sm text-text-dim">
        {locked
          ? t("locked")
          : tournament.picks_lock_at
            ? t("locksAt", {
                date: format.dateTime(new Date(tournament.picks_lock_at), {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: DISPLAY_TIME_ZONE,
                }),
              })
            : t("notScheduled")}
      </p>
      {!user && !locked && (
        <Link href={signInHref(`/${locale}/tournois/${tournamentId}/pronos`)} className="mt-3 block rounded-xl bg-ice py-3 text-center font-bold text-on-ice">
          {t("signInToPlay")}
        </Link>
      )}
      {pointsBySource.size > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-2 text-sm">
          {SOURCES.filter((s) => pointsBySource.has(s)).map((s) => (
            <li key={s} className="flex justify-between rounded-xl bg-card px-3 py-2">
              <span>{t(`source_${s}`)}</span>
              <span className="font-bold text-gold">{t("points", { points: pointsBySource.get(s)! })}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        {options.M.length + options.W.length === 0 ? (
          <p className="text-center text-text-dim">{t("noDraw")}</p>
        ) : (
          <TournamentPicksForm tournamentId={tournamentId} options={options} nations={nations} initial={initial} canPlay={canPlay} />
        )}
      </div>
    </main>
  );
}
