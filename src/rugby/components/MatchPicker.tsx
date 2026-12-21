"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { saveMatchPick } from "@/app/[locale]/rugby/actions";
import { OUTCOME_MULTIPLIER, type Outcome } from "@/teamsport/lib/scoring";

export interface PickerTeam {
  name: string;
  flag: string;
}

export interface PickerOutcome {
  outcome: Outcome;
  /** Tranche (1 à 4) ; 0 pour le nul. */
  band: number;
  min: number;
  max: number | null;
  odds: number;
}

export interface PickerPlayer {
  id: string;
  name: string;
  position: string | null;
  side: "H" | "A";
  odds: number;
}

/**
 * Prono d'un match : issue (vainqueur et écart), joueur du match et, sur les matchs « score
 * parfait », total de l'équipe gagnante. Un seul bouton enregistre le tout.
 */
export function MatchPicker({
  matchId,
  home,
  away,
  outcomes,
  players,
  perfectScore,
  initial,
  canPlay,
}: {
  matchId: string;
  home: PickerTeam;
  away: PickerTeam;
  outcomes: PickerOutcome[];
  players: PickerPlayer[];
  perfectScore: boolean;
  initial: { outcome: Outcome | null; playerId: string | null; winnerScore: number | null };
  canPlay: boolean;
}) {
  const t = useTranslations("Rugby");
  const [outcome, setOutcome] = useState<Outcome | null>(initial.outcome);
  const [playerId, setPlayerId] = useState<string | null>(initial.playerId);
  const [winnerScore, setWinnerScore] = useState<string>(initial.winnerScore != null ? String(initial.winnerScore) : "");
  const [status, setStatus] = useState<"idle" | "saved" | "locked" | "error" | "incomplete">("idle");
  const [pending, startTransition] = useTransition();

  const side = (s: "H" | "A") => outcomes.filter((o) => o.outcome[0] === s).sort((a, b) => a.band - b.band);
  const draw = outcomes.find((o) => o.outcome === "D");
  const bandLabel = (o: PickerOutcome) => (o.max == null ? t("bandOpen", { min: o.min }) : t("band", { min: o.min, max: o.max }));

  function choose(o: Outcome) {
    if (!canPlay) return;
    setStatus("idle");
    setOutcome(o);
  }

  function save() {
    if (!outcome) {
      setStatus("incomplete");
      return;
    }
    const score = winnerScore.trim() === "" ? null : Number(winnerScore);
    startTransition(async () => {
      const res = await saveMatchPick(matchId, outcome, playerId, perfectScore ? score : null);
      setStatus(res.ok ? "saved" : res.error === "locked" ? "locked" : "error");
    });
  }

  const outcomeButton = (o: PickerOutcome, label: string) => {
    const selected = outcome === o.outcome;
    return (
      <button
        key={o.outcome}
        type="button"
        disabled={!canPlay}
        onClick={() => choose(o.outcome)}
        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition ${
          selected ? "bg-ice font-semibold text-on-ice" : "bg-bg2 text-text"
        }`}
      >
        <span className="whitespace-nowrap">{label}</span>
        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${selected ? "bg-on-ice/15" : "bg-card text-gold"}`}>
          {t("pointsShort", { points: o.odds * OUTCOME_MULTIPLIER })}
        </span>
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="font-bold">{t("stepOutcome")}</h2>
        <p className="mt-1 text-xs text-text-dim">{t("stepOutcomeHelp")}</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {(["H", "A"] as const).map((s) => (
            <div key={s} className="flex flex-col gap-1.5">
              <p className="truncate text-center text-sm font-semibold">
                <span aria-hidden>{(s === "H" ? home : away).flag}</span> {t("winsBy", { team: (s === "H" ? home : away).name })}
              </p>
              {side(s).map((o) => outcomeButton(o, bandLabel(o)))}
            </div>
          ))}
        </div>
        {draw && <div className="mt-2">{outcomeButton(draw, t("draw"))}</div>}
      </section>

      {perfectScore && (
        <section className="rounded-2xl border border-gold/60 bg-card p-4">
          <h2 className="font-bold text-gold">⭐ {t("stepPerfect")}</h2>
          <p className="mt-1 text-xs text-text-dim">{t("stepPerfectHelp")}</p>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={200}
            disabled={!canPlay}
            value={winnerScore}
            onChange={(e) => {
              setStatus("idle");
              setWinnerScore(e.target.value);
            }}
            placeholder="27"
            className="mt-3 w-24 rounded-xl border border-border bg-bg2 px-3 py-2 text-center text-lg font-bold tabular-nums"
          />
        </section>
      )}

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="font-bold">{t("stepPlayer")}</h2>
        <p className="mt-1 text-xs text-text-dim">{t("stepPlayerHelp")}</p>
        {players.length === 0 ? (
          <p className="mt-3 text-sm text-text-dim">{t("noPlayers")}</p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(["H", "A"] as const).map((s) => (
              <ul key={s} className="flex flex-col gap-1.5">
                <li className="truncate text-sm font-semibold">
                  <span aria-hidden>{(s === "H" ? home : away).flag}</span> {(s === "H" ? home : away).name}
                </li>
                {players
                  .filter((p) => p.side === s)
                  .map((p) => {
                    const selected = playerId === p.id;
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          disabled={!canPlay}
                          onClick={() => {
                            setStatus("idle");
                            setPlayerId(selected ? null : p.id);
                          }}
                          className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ${selected ? "bg-ice font-semibold text-on-ice" : "bg-bg2"}`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{p.name}</span>
                            {p.position && <span className={`block truncate text-xs ${selected ? "text-on-ice/80" : "text-text-dim"}`}>{p.position}</span>}
                          </span>
                          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${selected ? "bg-on-ice/15" : "bg-card text-gold"}`}>
                            {t("odds", { odds: p.odds })}
                          </span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
            ))}
          </div>
        )}
      </section>

      {canPlay && (
        <div className="sticky bottom-24 flex flex-col items-center gap-1">
          <button type="button" onClick={save} disabled={pending} className="w-full rounded-xl bg-ice py-3 text-center font-bold text-on-ice shadow-lg disabled:opacity-60">
            {pending ? t("saving") : t("save")}
          </button>
          {status === "saved" && <span className="rounded-full bg-card px-3 py-1 text-sm text-gold shadow">{t("saved")}</span>}
          {status === "incomplete" && <span className="rounded-full bg-card px-3 py-1 text-sm text-red shadow">{t("incomplete")}</span>}
          {status === "locked" && <span className="rounded-full bg-card px-3 py-1 text-sm text-red shadow">{t("errorLocked")}</span>}
          {status === "error" && <span className="rounded-full bg-card px-3 py-1 text-sm text-red shadow">{t("error")}</span>}
        </div>
      )}
    </div>
  );
}
