"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { saveTournamentPicks, type TournamentPicksInput } from "@/app/[locale]/tennis/tournois/[tournamentId]/actions";

export interface PickOption {
  id: string;
  label: string;
  seed: number | null;
  odds: number | null;
}

type DrawKey = "M" | "W";

/** Formulaire des pronos du tournoi : par tableau, vainqueur, 3 joueurs à cotes, Pépite, Géant ; nation. */
export function TournamentPicksForm({
  tournamentId,
  options,
  nations,
  initial,
  canPlay,
}: {
  tournamentId: string;
  options: Record<DrawKey, PickOption[]>;
  nations: Array<{ code: string; name: string }>;
  initial: TournamentPicksInput;
  canPlay: boolean;
}) {
  const t = useTranslations("Tennis");
  const router = useRouter();
  const [picks, setPicks] = useState<TournamentPicksInput>(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const setDraw = (draw: DrawKey, patch: Partial<TournamentPicksInput["draws"]["M"]>) =>
    setPicks((p) => ({ ...p, draws: { ...p.draws, [draw]: { ...p.draws[draw], ...patch } } }));
  const label = (o: PickOption, withOdds = false) =>
    `${o.label}${o.seed ? ` (${o.seed})` : ""}${withOdds && o.odds ? ` · ${t("oddsValue", { odds: o.odds })}` : ""}`;
  const select = (value: string | null, onChange: (v: string | null) => void, list: PickOption[], withOdds = false) => (
    <select
      value={value ?? ""}
      disabled={!canPlay}
      onChange={(e) => onChange(e.target.value || null)}
      className="w-full rounded-lg border border-border bg-bg px-2 py-2 text-sm disabled:opacity-80"
    >
      <option value="">{t("choose")}</option>
      {list.map((o) => (
        <option key={o.id} value={o.id}>
          {label(o, withOdds)}
        </option>
      ))}
    </select>
  );
  const field = (title: string, help: string, control: React.ReactNode) => (
    <div className="flex flex-col gap-1">
      <div className="text-sm font-semibold">{title}</div>
      <div className="text-xs text-text-dim">{help}</div>
      {control}
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {(["M", "W"] as const).map((draw) => {
        const list = options[draw];
        const d = picks.draws[draw];
        return (
          <section key={draw} className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
            <h2 className="text-lg font-bold">{draw === "M" ? t("men") : t("women")}</h2>
            {field(t("pickWinner"), t("pickWinnerHelp"), select(d.winner, (v) => setDraw(draw, { winner: v }), list))}
            {field(
              t("pickOdds"),
              t("pickOddsHelp"),
              <div className="flex flex-col gap-2">
                {[0, 1, 2].map((i) => (
                  <div key={i}>
                    {select(
                      d.odds[i] ?? null,
                      (v) => setDraw(draw, { odds: [0, 1, 2].map((j) => (j === i ? v : (d.odds[j] ?? null))) }),
                      list,
                      true
                    )}
                  </div>
                ))}
              </div>
            )}
            {field(t("pickPepite"), t("pickPepiteHelp"), select(d.pepite, (v) => setDraw(draw, { pepite: v }), list.filter((o) => !o.seed)))}
            {field(t("pickGeant"), t("pickGeantHelp"), select(d.geant, (v) => setDraw(draw, { geant: v }), list.filter((o) => o.seed != null && o.seed <= 8)))}
          </section>
        );
      })}
      <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4">
        {field(
          t("pickNation"),
          t("pickNationHelp"),
          <select
            value={picks.nation ?? ""}
            disabled={!canPlay}
            onChange={(e) => setPicks((p) => ({ ...p, nation: e.target.value || null }))}
            className="w-full rounded-lg border border-border bg-bg px-2 py-2 text-sm"
          >
            <option value="">{t("choose")}</option>
            {nations.map((n) => (
              <option key={n.code} value={n.code}>
                {n.name}
              </option>
            ))}
          </select>
        )}
      </section>
      {canPlay && (
        <div className="sticky bottom-24 flex flex-col gap-1">
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await saveTournamentPicks(tournamentId, picks);
                setStatus(r.ok ? t("saved") : r.error === "invalid" ? t(`picksInvalid_${r.detail ?? "other"}`) : r.error === "locked" ? t("errorLocked") : t("error"));
                if (r.ok) router.refresh();
              })
            }
            className="rounded-xl bg-ice py-3 font-bold text-on-ice shadow-lg disabled:opacity-60"
          >
            {pending ? t("saving") : t("save")}
          </button>
          {status && <p className="text-center text-sm text-text-dim">{status}</p>}
        </div>
      )}
    </div>
  );
}
