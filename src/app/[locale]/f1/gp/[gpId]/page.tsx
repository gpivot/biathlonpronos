import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { DISPLAY_TIME_ZONE } from "@/lib/displayTimeZone";
import { getAuthUser } from "@/lib/supabase/server";
import { getClock } from "@/lib/clock";
import { createClient } from "@/f1/lib/supabase/server";
import { F1Header } from "@/f1/components/F1Header";
import { DriverPicker, type PickerDriver } from "@/f1/components/DriverPicker";
import { raceOddsByDriver, sprintOddsByDriver } from "@/f1/lib/gpLedger";
import {
  driverName,
  flagEmoji,
  GP_COLUMNS,
  GP_DRIVER_COLUMNS,
  gpKinds,
  isLocked,
  lockTime,
  parseKind,
  type GpDriverInfo,
  type GrandPrix,
} from "@/f1/lib/gp";
import { finishingPos, polePoints, racePoints, sprintPoints, type PickKind } from "@/f1/lib/scoring";

// Résultats et pronos changent à tout moment : jamais de page figée au build.
export const dynamic = "force-dynamic";

/**
 * Grand Prix F1Pronos : un onglet par épreuve du week-end (sprint, pole, course). Épreuve ouverte :
 * choix des pilotes ; épreuve fermée : ses choix, les résultats et ses points.
 */
export default async function F1GrandPrixPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; gpId: string }>;
  searchParams: Promise<{ epreuve?: string }>;
}) {
  const { locale, gpId } = await params;
  const sp = await searchParams;
  setRequestLocale(locale as Locale);
  const [t, format] = await Promise.all([getTranslations("F1"), getFormatter()]);
  const supabase = createClient();

  const { data: gpRow } = await supabase.from("grands_prix").select(GP_COLUMNS).eq("id", gpId).maybeSingle();
  if (!gpRow) notFound();
  const gp = gpRow as GrandPrix;
  const { now } = await getClock();
  const kind = parseKind(sp.epreuve, gp, now);
  const locked = isLocked(gp, kind, now);

  const [{ data: rows }, {
    data: { user },
  }] = await Promise.all([supabase.from("gp_drivers").select(GP_DRIVER_COLUMNS).eq("gp_id", gpId), getAuthUser()]);
  const drivers = (rows ?? []) as unknown as GpDriverInfo[];
  const [{ data: myPicks }, { data: myLedger }] = await Promise.all([
    user
      ? supabase.from("predictions").select("kind, slot, driver_id").eq("gp_id", gpId).eq("user_id", user.id).order("slot")
      : Promise.resolve({ data: [] }),
    user ? supabase.from("score_ledger").select("kind, points, detail").eq("gp_id", gpId).eq("user_id", user.id) : Promise.resolve({ data: [] }),
  ]);
  const picksOf = (k: PickKind) => ((myPicks ?? []) as { kind: PickKind; driver_id: string }[]).filter((p) => p.kind === k).map((p) => p.driver_id);
  const ledgerOf = (k: PickKind) => ((myLedger ?? []) as { kind: PickKind; points: number; detail: any }[]).find((l) => l.kind === k) ?? null;

  const raceOdds = raceOddsByDriver(drivers);
  const sprintOdds = sprintOddsByDriver(drivers);
  const oddsFor = (d: GpDriverInfo) => (kind === "race" ? raceOdds.get(d.driver_id) : kind === "sprint" ? sprintOdds.get(d.driver_id) : d.odds) ?? d.odds;
  const gridFor = (d: GpDriverInfo) => (kind === "race" ? d.grid_pos : kind === "sprint" ? d.sprint_grid_pos : null);
  const byId = new Map(drivers.map((d) => [d.driver_id, d]));

  const pickerDrivers: PickerDriver[] = drivers
    .map((d) => ({
      id: d.driver_id,
      name: driverName(d.drivers),
      code: d.drivers?.code ?? null,
      team: d.teams?.name ?? null,
      teamColor: d.teams?.color ?? null,
      odds: oddsFor(d),
      grid: gridFor(d),
    }))
    .sort((a, b) => a.odds - b.odds || a.name.localeCompare(b.name));

  const mine = picksOf(kind);
  const ledger = ledgerOf(kind);
  const canPlay = !!user && !user.is_anonymous && !locked;
  const lockAt = lockTime(gp, kind);
  const dateOpts = { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: DISPLAY_TIME_ZONE } as const;

  // Résultats de l'épreuve : place qui compte pour les points.
  const posOf = (d: GpDriverInfo) =>
    kind === "race" ? finishingPos(d.race_pos, d.race_status) : kind === "sprint" ? d.sprint_pos : d.quali_pos;
  const pointsOf = (d: GpDriverInfo) => {
    const pos = posOf(d);
    if (kind === "race") return racePoints(raceOdds.get(d.driver_id) ?? d.odds, pos);
    if (kind === "sprint") return sprintPoints(sprintOdds.get(d.driver_id) ?? d.odds, pos);
    return polePoints(pos);
  };
  const hasResults = drivers.some((d) => posOf(d) != null || (kind === "race" && d.race_status && d.race_status !== "classified"));
  const classified = drivers
    .filter((d) => posOf(d) != null)
    .sort((a, b) => (posOf(a) ?? 99) - (posOf(b) ?? 99));
  const outOfRace = kind === "race" ? drivers.filter((d) => d.race_status && d.race_status !== "classified") : [];
  const tabHref = (k: PickKind) => `/gp/${gpId}?epreuve=${k}`;
  const maxPicks = kind === "race" ? 3 : 1;

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <F1Header backHref="/" />
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-text-dim">{t("roundOf", { round: gp.round, season: gp.season })}</p>
      <h1 className="mt-1 flex items-center gap-2 text-2xl font-extrabold">
        <span aria-hidden>{flagEmoji(gp.country_code)}</span>
        {gp.name}
      </h1>
      {gp.circuit && <p className="text-sm text-text-dim">{gp.circuit}</p>}

      <nav className="mt-4 grid gap-2" style={{ gridTemplateColumns: `repeat(${gpKinds(gp).length}, minmax(0, 1fr))` }}>
        {gpKinds(gp).map((k) => (
          <Link
            key={k}
            href={tabHref(k)}
            className={`rounded-xl py-2 text-center text-sm font-semibold ${k === kind ? "bg-ice text-on-ice" : "bg-card text-text-dim"}`}
          >
            {t(`kind_${k}`)}
          </Link>
        ))}
      </nav>

      <section className="mt-4 rounded-2xl border border-border bg-card p-4 text-sm">
        <p className="font-semibold">{t(`howTo_${kind}`)}</p>
        <p className="mt-1 text-text-dim">
          {locked ? t("locked") : lockAt ? t("locksAt", { date: format.dateTime(new Date(lockAt), dateOpts) }) : t("notScheduled")}
        </p>
      </section>

      {!user && !locked && (
        <Link href="/sign-in" className="mt-3 block rounded-xl bg-ice py-3 text-center font-bold text-on-ice">
          {t("signInToPlay")}
        </Link>
      )}

      {drivers.length === 0 ? (
        <p className="mt-6 text-center text-text-dim">{t("noDrivers")}</p>
      ) : !locked ? (
        <div className="mt-4">
          <DriverPicker key={kind} gpId={gpId} kind={kind} max={maxPicks} drivers={pickerDrivers} initial={mine} canPlay={canPlay} showOdds={kind !== "pole"} />
        </div>
      ) : (
        <>
          <section className="mt-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">{t("myPicks")}</h2>
              {ledger && <span className="font-bold tabular-nums text-gold">{t("points", { points: ledger.points })}</span>}
            </div>
            {mine.length === 0 ? (
              <p className="mt-2 text-sm text-text-dim">{t("noPick")}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {mine.map((id) => {
                  const d = byId.get(id);
                  const pos = d ? posOf(d) : null;
                  return (
                    <li key={id} className="flex items-center gap-2">
                      <span className="h-5 w-1 rounded-full" style={{ background: d?.teams?.color ?? "currentColor" }} aria-hidden />
                      <span className="flex-1 truncate">{driverName(d?.drivers)}</span>
                      {kind !== "pole" && d && <span className="text-xs text-text-dim">{t("odds", { odds: oddsFor(d) })}</span>}
                      <span className="w-12 text-right text-xs text-text-dim">{pos != null ? t("pos", { pos }) : hasResults ? "—" : ""}</span>
                      {hasResults && d && <span className="w-14 text-right font-semibold tabular-nums">{pointsOf(d)}</span>}
                    </li>
                  );
                })}
              </ul>
            )}
            {ledger?.detail?.perfect && <p className="mt-2 text-sm font-semibold text-gold">⭐ {t("perfect")}</p>}
            {!ledger?.detail?.perfect && ledger?.detail?.combo && (
              <p className="mt-2 text-sm font-semibold text-gold">{t(`combo_${ledger.detail.combo}`, { bonus: ledger.detail.comboBonus })}</p>
            )}
          </section>

          <section className="mt-4">
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-text-dim">{t(`results_${kind}`)}</h2>
            {!hasResults ? (
              <p className="mt-3 text-center text-sm text-text-dim">{t("resultsPending")}</p>
            ) : (
              <ol className="mt-3 flex flex-col gap-1">
                {[...classified, ...outOfRace].map((d) => {
                  const pos = posOf(d);
                  const isMine = mine.includes(d.driver_id);
                  return (
                    <li key={d.driver_id} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${isMine ? "bg-ice/15 font-semibold" : "bg-card"}`}>
                      <span className="w-8 text-right tabular-nums text-text-dim">{pos ?? t(`status_${d.race_status}`)}</span>
                      <span className="h-5 w-1 rounded-full" style={{ background: d.teams?.color ?? "currentColor" }} aria-hidden />
                      <span className="flex-1 truncate">{driverName(d.drivers)}</span>
                      {kind !== "pole" && <span className="text-xs text-text-dim">{t("odds", { odds: oddsFor(d) })}</span>}
                      <span className="w-14 text-right tabular-nums text-gold">{pointsOf(d) !== 0 ? pointsOf(d) : ""}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </>
      )}
    </main>
  );
}
