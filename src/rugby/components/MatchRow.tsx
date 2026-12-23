import { Link } from "@/i18n/navigation";
import { flagFor, hasScore, type Match, type Team } from "@/rugby/lib/match";

/** Ligne d'un match : équipes, score ou horaire, et une pastille (prono fait, points…). */
export function MatchRow({
  match,
  home,
  away,
  when,
  status,
  highlight = false,
  perfectLabel,
}: {
  match: Match;
  home: Team | undefined;
  away: Team | undefined;
  when: string;
  status: string | null;
  highlight?: boolean;
  perfectLabel: string;
}) {
  const scored = hasScore(match);
  return (
    <Link href={`/match/${match.id}`} className={`block rounded-2xl border bg-card px-4 py-3 ${highlight ? "border-ice/60" : "border-border"}`}>
      <div className="flex items-center justify-between text-xs text-text-dim">
        <span>
          {when}
          {match.perfect_score && <span className="ml-2 rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-gold">⭐ {perfectLabel}</span>}
        </span>
        {status && <span className={highlight ? "font-semibold text-ice" : "font-semibold text-gold"}>{status}</span>}
      </div>
      <div className="mt-1.5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <span className="flex min-w-0 items-center gap-2 font-semibold">
          <span className="text-xl" aria-hidden>
            {flagFor(home?.country_code)}
          </span>
          <span className="truncate">{home?.name ?? "?"}</span>
        </span>
        <span className="text-center font-extrabold tabular-nums">{scored ? `${match.home_score} – ${match.away_score}` : "–"}</span>
        <span className="flex min-w-0 items-center justify-end gap-2 font-semibold">
          <span className="truncate">{away?.name ?? "?"}</span>
          <span className="text-xl" aria-hidden>
            {flagFor(away?.country_code)}
          </span>
        </span>
      </div>
    </Link>
  );
}
