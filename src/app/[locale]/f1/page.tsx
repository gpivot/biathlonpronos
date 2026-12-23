import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { DISPLAY_TIME_ZONE } from "@/lib/displayTimeZone";
import { getAuthUser } from "@/lib/supabase/server";
import { getClock } from "@/lib/clock";
import { createClient } from "@/f1/lib/supabase/server";
import { F1Header } from "@/f1/components/F1Header";
import { flagEmoji, GP_COLUMNS, gpKinds, isLocked, type GrandPrix } from "@/f1/lib/gp";

// Grands Prix, résultats et pronos changent à tout moment : jamais de page figée au build.
export const dynamic = "force-dynamic";

/** Accueil F1Pronos : prochain Grand Prix mis en avant, puis le calendrier de la saison. */
export default async function F1HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const [t, format] = await Promise.all([getTranslations("F1"), getFormatter()]);
  const supabase = createClient();
  const [{ data: gpRows }, {
    data: { user },
  }, { now }] = await Promise.all([
    supabase.from("grands_prix").select(GP_COLUMNS).eq("is_visible", true).order("season", { ascending: false }).order("round"),
    getAuthUser(),
    getClock(),
  ]);
  const all = (gpRows ?? []) as GrandPrix[];
  const season = all[0]?.season;
  const gps = all.filter((g) => g.season === season);
  const next = gps.find((g) => !isLocked(g, "race", now));

  const { data: myLedger } =
    user && gps.length
      ? await supabase.from("score_ledger").select("gp_id, points").eq("user_id", user.id).in("gp_id", gps.map((g) => g.id))
      : { data: [] };
  const myPoints = new Map<string, number>();
  for (const l of (myLedger ?? []) as { gp_id: string; points: number }[]) myPoints.set(l.gp_id, (myPoints.get(l.gp_id) ?? 0) + l.points);
  const total = [...myPoints.values()].reduce((s, p) => s + p, 0);
  const dateOpts = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: DISPLAY_TIME_ZONE } as const;

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <F1Header />
      <p className="text-text-dim">{t("tagline")}</p>

      {next && (
        <Link href={`/gp/${next.id}`} className="mt-4 block overflow-hidden rounded-2xl border border-ice/60 bg-card">
          <div className="h-2 bg-[repeating-linear-gradient(90deg,rgb(var(--c-text))_0_10px,transparent_10px_20px)] opacity-80" aria-hidden />
          <div className="p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ice">{t("nextGp")}</p>
            <p className="mt-1 flex items-center gap-2 text-xl font-extrabold">
              <span aria-hidden>{flagEmoji(next.country_code)}</span>
              {next.name}
            </p>
            <ul className="mt-2 flex flex-col gap-0.5 text-sm text-text-dim">
              {gpKinds(next).map((k) => {
                const at = k === "pole" ? next.quali_at : k === "sprint" ? next.sprint_at : next.race_at;
                return (
                  <li key={k}>
                    {t(`session_${k}`)} : {at ? format.dateTime(new Date(at), dateOpts) : "—"}
                  </li>
                );
              })}
            </ul>
            <span className="mt-3 block rounded-xl bg-ice py-2.5 text-center font-bold text-on-ice">{t("play")} →</span>
          </div>
        </Link>
      )}

      {user && total !== 0 && (
        <p className="mt-4 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
          {t("mySeason", { season: season ?? "" })} <span className="float-right font-bold text-gold">{t("points", { points: total })}</span>
        </p>
      )}

      <h1 className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-text-dim">{t("calendar", { season: season ?? "" })}</h1>
      <ul className="mt-3 flex flex-col gap-2">
        {gps.map((gp) => {
          const done = isLocked(gp, "race", now);
          const pts = myPoints.get(gp.id);
          return (
            <li key={gp.id}>
              <Link href={`/gp/${gp.id}`} className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                <span className="w-6 text-right text-sm tabular-nums text-text-dim">{gp.round}</span>
                <span className="text-xl" aria-hidden>
                  {flagEmoji(gp.country_code)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {gp.name}
                    {gp.sprint_at && <span className="ml-2 rounded bg-ice/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-ice">{t("sprintBadge")}</span>}
                  </span>
                  <span className="block text-xs text-text-dim">
                    {format.dateTime(new Date(gp.race_at), { day: "numeric", month: "long", timeZone: DISPLAY_TIME_ZONE })}
                  </span>
                </span>
                {pts != null ? (
                  <span className="font-bold tabular-nums text-gold">{pts}</span>
                ) : (
                  <span className="text-xs text-text-dim">{done ? t("finished") : t("open")}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {gps.length === 0 && <p className="mt-6 text-center text-text-dim">{t("noGp")}</p>}
    </main>
  );
}
