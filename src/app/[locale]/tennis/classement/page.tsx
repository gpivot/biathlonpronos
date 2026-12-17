import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getAuthUser } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/admin/fetchAll";
import { createClient } from "@/tennis/lib/supabase/server";
import { TennisHeader } from "@/tennis/components/TennisHeader";
import { buildStandings, type LedgerEntry } from "@/tennis/lib/standings";


// Tournois, résultats et pronos changent à tout moment : jamais de page figée au build.
export const dynamic = "force-dynamic";
/** Classement TennisPronos d'un tournoi (grand livre tennis.score_ledger, départage du règlement). */
export default async function TennisStandingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tournoi?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Tennis");
  const supabase = createClient();

  const { data: tournaments } = await supabase
    .from("tournaments")
    .select("id, name")
    .eq("is_visible", true)
    .order("starts_on", { ascending: false });
  const tournament = (tournaments ?? []).find((x) => x.id === sp.tournoi) ?? (tournaments ?? [])[0];

  const [ledger, {
    data: { user },
  }] = await Promise.all([
    tournament
      ? fetchAll<LedgerEntry>((from, to) =>
          supabase.from("score_ledger").select("user_id, source, draw, points, detail").eq("tournament_id", tournament.id).order("id").range(from, to)
        )
      : Promise.resolve([] as LedgerEntry[]),
    getAuthUser(),
  ]);
  const standings = buildStandings(ledger);
  const ids = standings.map((s) => s.userId);
  const pseudos = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from("profiles").select("id, pseudo").in("id", ids.slice(i, i + 200));
    for (const p of data ?? []) pseudos.set(p.id, p.pseudo);
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-xl px-4 pb-10">
      <TennisHeader backHref="/" />
      <h1 className="text-2xl font-extrabold">{t("standings")}</h1>
      {(tournaments ?? []).length > 1 && (
        <nav className="mt-3 flex flex-wrap gap-2">
          {(tournaments ?? []).map((x) => (
            <Link
              key={x.id}
              href={`/classement?tournoi=${x.id}`}
              className={`rounded-full px-3 py-1.5 text-sm ${x.id === tournament?.id ? "bg-ice font-semibold text-on-ice" : "bg-card text-text-dim"}`}
            >
              {x.name}
            </Link>
          ))}
        </nav>
      )}
      {tournament && <p className="mt-2 text-sm text-text-dim">{tournament.name}</p>}
      {standings.length === 0 ? (
        <p className="mt-6 text-center text-text-dim">{t("noStandings")}</p>
      ) : (
        <ol className="mt-4 flex flex-col gap-1">
          {standings.map((s) => (
            <li
              key={s.userId}
              className={`flex items-center gap-3 rounded-xl px-3 py-2 ${s.userId === user?.id ? "bg-ice/15 font-semibold" : "bg-card"}`}
            >
              <span className="w-8 text-right tabular-nums text-text-dim">{s.rank}</span>
              <span className="flex-1 truncate">{pseudos.get(s.userId) ?? "—"}</span>
              <span className="text-xs text-text-dim">{t("correctPicks", { count: s.correctPicks })}</span>
              <span className="w-16 text-right font-bold tabular-nums text-gold">{s.points}</span>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
