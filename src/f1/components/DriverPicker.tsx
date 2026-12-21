"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { saveF1Picks } from "@/app/[locale]/f1/gp/[gpId]/actions";
import type { PickKind } from "@/f1/lib/scoring/rules";

export interface PickerDriver {
  id: string;
  name: string;
  code: string | null;
  team: string | null;
  teamColor: string | null;
  /** Cote affichée (réajustée selon la grille quand elle est connue). */
  odds: number;
  /** Place sur la grille, si connue. */
  grid: number | null;
}

/** Choix des pilotes d'une épreuve (3 pour la course, 1 pour le sprint ou la pole), enregistrés d'un bouton. */
export function DriverPicker({
  gpId,
  kind,
  max,
  drivers,
  initial,
  canPlay,
  showOdds = true,
}: {
  gpId: string;
  kind: PickKind;
  max: number;
  drivers: PickerDriver[];
  initial: string[];
  canPlay: boolean;
  showOdds?: boolean;
}) {
  const t = useTranslations("F1");
  const [picks, setPicks] = useState<string[]>(initial);
  const [status, setStatus] = useState<"idle" | "saved" | "locked" | "error" | "incomplete">("idle");
  const [pending, startTransition] = useTransition();

  function toggle(id: string) {
    if (!canPlay) return;
    setStatus("idle");
    setPicks((p) => {
      if (p.includes(id)) return p.filter((x) => x !== id);
      if (max === 1) return [id];
      return p.length >= max ? p : [...p, id];
    });
  }

  function save() {
    if (picks.length !== max) {
      setStatus("incomplete");
      return;
    }
    startTransition(async () => {
      const res = await saveF1Picks(gpId, kind, picks);
      setStatus(res.ok ? "saved" : res.error === "locked" ? "locked" : "error");
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-text-dim">{t("picksCount", { done: picks.length, total: max })}</p>
      <ul className="flex flex-col gap-1.5">
        {drivers.map((d) => {
          const selected = picks.includes(d.id);
          return (
            <li key={d.id}>
              <button
                type="button"
                disabled={!canPlay}
                onClick={() => toggle(d.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition ${
                  selected ? "bg-ice font-semibold text-on-ice" : "bg-bg2 text-text"
                }`}
              >
                <span className="h-8 w-1.5 flex-shrink-0 rounded-full" style={{ background: d.teamColor ?? "currentColor" }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{d.name}</span>
                  <span className={`block truncate text-xs ${selected ? "text-on-ice/80" : "text-text-dim"}`}>
                    {[d.team, d.grid != null ? t("gridPos", { pos: d.grid >= 99 ? t("pitLane") : d.grid }) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {showOdds && (
                  <span className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${selected ? "bg-on-ice/15" : "bg-card text-gold"}`}>
                    {t("odds", { odds: d.odds })}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {canPlay && (
        <div className="sticky bottom-24 mt-2 flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="w-full rounded-xl bg-ice py-3 text-center font-bold text-on-ice shadow-lg disabled:opacity-60"
          >
            {pending ? t("saving") : t("save")}
          </button>
          {status === "saved" && <span className="rounded-full bg-card px-3 py-1 text-sm text-gold shadow">{t("saved")}</span>}
          {status === "incomplete" && <span className="rounded-full bg-card px-3 py-1 text-sm text-red shadow">{t("incomplete", { total: max })}</span>}
          {status === "locked" && <span className="rounded-full bg-card px-3 py-1 text-sm text-red shadow">{t("errorLocked")}</span>}
          {status === "error" && <span className="rounded-full bg-card px-3 py-1 text-sm text-red shadow">{t("error")}</span>}
        </div>
      )}
    </div>
  );
}
