"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { saveCompetitionPick } from "@/app/[locale]/rugby/actions";
import { FAVORITE_WIN_MULTIPLIER, WINNER_MULTIPLIER } from "@/teamsport/lib/scoring";

export interface PickerCompetitionTeam {
  id: string;
  name: string;
  flag: string;
  odds: number;
}

/** Prono du tournoi : vainqueur final et équipe favorite (points à chacune de ses victoires). */
export function CompetitionPicker({
  competitionId,
  teams,
  initial,
  canPlay,
}: {
  competitionId: string;
  teams: PickerCompetitionTeam[];
  initial: { winner: string | null; favorite: string | null };
  canPlay: boolean;
}) {
  const t = useTranslations("Rugby");
  const [winner, setWinner] = useState(initial.winner);
  const [favorite, setFavorite] = useState(initial.favorite);
  const [status, setStatus] = useState<"idle" | "saved" | "locked" | "error" | "incomplete">("idle");
  const [pending, startTransition] = useTransition();

  function save() {
    if (!winner && !favorite) {
      setStatus("incomplete");
      return;
    }
    startTransition(async () => {
      const res = await saveCompetitionPick(competitionId, winner, favorite);
      setStatus(res.ok ? "saved" : res.error === "locked" ? "locked" : "error");
    });
  }

  const column = (label: string, help: string, value: string | null, set: (v: string | null) => void, multiplier: number) => (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-semibold">{label}</p>
      <p className="text-xs text-text-dim">{help}</p>
      {teams.map((team) => {
        const selected = value === team.id;
        return (
          <button
            key={team.id}
            type="button"
            disabled={!canPlay}
            onClick={() => {
              setStatus("idle");
              set(selected ? null : team.id);
            }}
            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ${selected ? "bg-ice font-semibold text-on-ice" : "bg-bg2"}`}
          >
            <span aria-hidden>{team.flag}</span>
            <span className="min-w-0 flex-1 truncate">{team.name}</span>
            <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${selected ? "bg-on-ice/15" : "bg-card text-gold"}`}>
              {t("pointsShort", { points: team.odds * multiplier })}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        {column(t("winnerPick"), t("winnerPickHelp"), winner, setWinner, WINNER_MULTIPLIER)}
        {column(t("favoritePick"), t("favoritePickHelp"), favorite, setFavorite, FAVORITE_WIN_MULTIPLIER)}
      </div>
      {canPlay && (
        <div className="flex flex-col items-center gap-1">
          <button type="button" onClick={save} disabled={pending} className="w-full rounded-xl bg-ice py-2.5 text-center font-bold text-on-ice disabled:opacity-60">
            {pending ? t("saving") : t("saveCompetition")}
          </button>
          {status === "saved" && <span className="text-sm text-gold">{t("saved")}</span>}
          {status === "incomplete" && <span className="text-sm text-red">{t("incompleteCompetition")}</span>}
          {status === "locked" && <span className="text-sm text-red">{t("errorLocked")}</span>}
          {status === "error" && <span className="text-sm text-red">{t("error")}</span>}
        </div>
      )}
    </div>
  );
}
