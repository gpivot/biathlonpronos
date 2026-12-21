import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getAuthUser } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/admin/fetchAll";
import { createClient } from "@/rugby/lib/supabase/server";
import { RugbyHeader } from "@/rugby/components/RugbyHeader";
import { buildRugbyStandings, type RugbyLedgerEntry } from "@/rugby/lib/ledger";

export const dynamic = "force-dynamic";

/** Classement d'une compétition RugbyPronos (grand livre rugby.score_ledger). */
export default async function RugbyStandingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ competition?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale as Locale);
  const t = await getTranslations("Rugby");
  const supabase = createClient();
  const { data: comps } = await supabase.from("competitions").select("id, name, season").eq("is_visible", true).order("season", { ascending: false }).order("name");
  const competitions = (comps ?? []) as { id: string; name: string; season: number }[];
  const current = competitions.find((c) => c.id === sp.competition) ?? competitions[0];

  const [ledger, {
    data: { user },
  }] = await Promise.all([
    current
      ? fetchAll<RugbyLedgerEntry>((from, to) =>
          supabase.from("score_ledger").select("user_id, match_id, kind, points").eq("competition_id", current.id).order("id").range(from, to)
        )
      : Promise.resolve([] as RugbyLedgerEntry[]),
    getAuthUser(),
  ]);
  const standings = buildRugbyStandings(ledger);
  const ids = standings.map((s) => s.userId);
  const pseudos = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from("profiles").select("id, pseudo").in("id", ids.slice(i, i + 200));
    for (const p of data ?? []) pseudos.set(p.id, p.pseudo);
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-10">
      <RugbyHeader backHref="/" />
      <h1 className="text-2xl font-extrabold">{t("standings")}</h1>
      {competitions.length > 1 && (
        <nav className="mt-3 flex flex-wrap gap-2">
          {competitions.map((c) => (
            <Link
              key={c.id}
              href={`/classement?competition=${c.id}`}
              className={`rounded-full px-3 py-1.5 text-sm ${c.id === current?.id ? "bg-ice font-semibold text-on-ice" : "bg-card text-text-dim"}`}
            >
              {c.name}
            </Link>
          ))}
        </nav>
      )}
      {current && <p className="mt-2 text-sm text-text-dim">{current.name}</p>}
      {standings.length === 0 ? (
        <p className="mt-6 text-center text-text-dim">{t("noStandings")}</p>
      ) : (
        <>
          <p className="mt-3 text-right text-xs text-text-dim">{t("standingsColumns")}</p>
          <ol className="mt-1 flex flex-col gap-1">
            {standings.map((s) => (
              <li key={s.userId} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${s.userId === user?.id ? "bg-ice/15 font-semibold" : "bg-card"}`}>
                <span className="w-8 text-right tabular-nums text-text-dim">{s.rank}</span>
                <span className="flex-1 truncate">{pseudos.get(s.userId) ?? "—"}</span>
                <span className="w-12 text-right text-xs tabular-nums text-text-dim">{s.matches}</span>
                <span className="w-16 text-right font-bold tabular-nums text-gold">{s.points}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
