import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getAuthUser } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/admin/fetchAll";
import { createClient } from "@/f1/lib/supabase/server";
import { F1Header } from "@/f1/components/F1Header";
import { buildF1Standings, type F1LedgerEntry } from "@/f1/lib/standings";

// Résultats et pronos changent à tout moment : jamais de page figée au build.
export const dynamic = "force-dynamic";

/** Classement F1Pronos de la saison (grand livre f1.score_ledger), avec le score du dernier Grand Prix. */
export default async function F1StandingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ saison?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("F1");
  const supabase = createClient();

  const { data: gpRows } = await supabase.from("grands_prix").select("id, season, round, name").eq("is_visible", true).order("round");
  const seasons = [...new Set((gpRows ?? []).map((g) => g.season as number))].sort((a, b) => b - a);
  const season = seasons.find((s) => String(s) === sp.saison) ?? seasons[0];
  const gps = (gpRows ?? []).filter((g) => g.season === season);
  const gpIds = gps.map((g) => g.id as string);

  const [ledger, {
    data: { user },
  }] = await Promise.all([
    gpIds.length
      ? fetchAll<F1LedgerEntry>((from, to) => supabase.from("score_ledger").select("user_id, gp_id, kind, points").in("gp_id", gpIds).order("id").range(from, to))
      : Promise.resolve([] as F1LedgerEntry[]),
    getAuthUser(),
  ]);
  const standings = buildF1Standings(ledger);
  // Dernier Grand Prix noté : son score à côté du total.
  const scored = new Set(ledger.map((l) => l.gp_id));
  const lastGp = [...gps].reverse().find((g) => scored.has(g.id));
  const lastPoints = new Map<string, number>();
  for (const l of ledger) if (l.gp_id === lastGp?.id) lastPoints.set(l.user_id, (lastPoints.get(l.user_id) ?? 0) + l.points);

  const ids = standings.map((s) => s.userId);
  const pseudos = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from("profiles").select("id, pseudo").in("id", ids.slice(i, i + 200));
    for (const p of data ?? []) pseudos.set(p.id, p.pseudo);
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <F1Header backHref="/" />
      <h1 className="text-2xl font-extrabold">{t("standings")}</h1>
      {seasons.length > 1 && (
        <nav className="mt-3 flex flex-wrap gap-2">
          {seasons.map((s) => (
            <Link
              key={s}
              href={`/classement?saison=${s}`}
              className={`rounded-full px-3 py-1.5 text-sm ${s === season ? "bg-ice font-semibold text-on-ice" : "bg-card text-text-dim"}`}
            >
              {s}
            </Link>
          ))}
        </nav>
      )}
      {season && <p className="mt-2 text-sm text-text-dim">{t("seasonLabel", { season })}</p>}
      {standings.length === 0 ? (
        <p className="mt-6 text-center text-text-dim">{t("noStandings")}</p>
      ) : (
        <>
          {lastGp && <p className="mt-3 text-right text-xs text-text-dim">{t("lastGpColumn", { name: lastGp.name })}</p>}
          <ol className="mt-1 flex flex-col gap-1">
            {standings.map((s) => (
              <li
                key={s.userId}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 ${s.userId === user?.id ? "bg-ice/15 font-semibold" : "bg-card"}`}
              >
                <span className="w-8 text-right tabular-nums text-text-dim">{s.rank}</span>
                <span className="flex-1 truncate">{pseudos.get(s.userId) ?? "—"}</span>
                {lastGp && <span className="w-12 text-right text-xs tabular-nums text-text-dim">{lastPoints.get(s.userId) ?? 0}</span>}
                <span className="w-16 text-right font-bold tabular-nums text-gold">{s.points}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
