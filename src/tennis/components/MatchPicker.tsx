"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { saveMatchPicks } from "@/app/[locale]/tennis/tournois/[tournamentId]/actions";

export interface PickerPlayer {
  id: string;
  name: string;
  nation: string | null;
  seed: number | null;
}

export interface PickerMatch {
  id: string;
  player1: PickerPlayer | null;
  player2: PickerPlayer | null;
  pickedId: string | null;
}

/** Liste des matchs d'un tour ouvert : un choix par match, enregistré d'un seul bouton. */
export function MatchPicker({ tournamentId, matches, canPlay }: { tournamentId: string; matches: PickerMatch[]; canPlay: boolean }) {
  const t = useTranslations("Tennis");
  const [picks, setPicks] = useState<Record<string, string>>(() =>
    Object.fromEntries(matches.filter((m) => m.pickedId).map((m) => [m.id, m.pickedId as string]))
  );
  const [status, setStatus] = useState<"idle" | "saved" | "locked" | "error">("idle");
  const [pending, startTransition] = useTransition();
  const playable = useMemo(() => matches.filter((m) => m.player1 && m.player2), [matches]);
  const done = playable.filter((m) => picks[m.id]).length;

  function choose(matchId: string, playerId: string) {
    if (!canPlay) return;
    setStatus("idle");
    setPicks((p) => ({ ...p, [matchId]: playerId }));
  }

  function save() {
    startTransition(async () => {
      const res = await saveMatchPicks(
        tournamentId,
        Object.entries(picks).map(([matchId, pickedId]) => ({ matchId, pickedId }))
      );
      setStatus(res.ok ? "saved" : res.error === "locked" ? "locked" : "error");
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-text-dim">{t("picksCount", { done, total: playable.length })}</p>
      {matches.map((m) => (
        <div key={m.id} className="grid grid-cols-2 gap-2 rounded-2xl border border-border bg-card p-2">
          {[m.player1, m.player2].map((p, i) =>
            p ? (
              <button
                key={p.id}
                type="button"
                disabled={!canPlay}
                onClick={() => choose(m.id, p.id)}
                className={`flex min-h-[52px] flex-col items-start justify-center rounded-xl px-3 py-2 text-left text-sm transition ${
                  picks[m.id] === p.id ? "bg-ice font-semibold text-on-ice" : "bg-bg2 text-text"
                }`}
              >
                <span className="truncate">{p.name}</span>
                <span className={`text-xs ${picks[m.id] === p.id ? "text-on-ice/80" : "text-text-dim"}`}>
                  {[p.nation, p.seed ? t("seed", { seed: p.seed }) : null].filter(Boolean).join(" · ")}
                </span>
              </button>
            ) : (
              <div key={i} className="flex min-h-[52px] items-center rounded-xl bg-bg2 px-3 text-sm text-text-dim">
                {t("toDecide")}
              </div>
            )
          )}
        </div>
      ))}
      {canPlay && (
        <div className="sticky bottom-4 mt-2 flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="w-full rounded-xl bg-ice py-3 text-center font-bold text-on-ice shadow-lg disabled:opacity-60"
          >
            {pending ? t("saving") : t("save")}
          </button>
          {status === "saved" && <span className="text-sm text-gold">{t("saved")}</span>}
          {status === "locked" && <span className="text-sm text-red">{t("errorLocked")}</span>}
          {status === "error" && <span className="text-sm text-red">{t("error")}</span>}
        </div>
      )}
    </div>
  );
}
