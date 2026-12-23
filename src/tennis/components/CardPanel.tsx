"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { playCard } from "@/app/[locale]/tennis/tournois/[tournamentId]/actions";

export interface CardInfo {
  id: string;
  type: "triple" | "double" | "assurance" | "sabotage";
  earnedRound: number;
  playedMatchId: string | null;
  targetUserId: string | null;
  /** Match où la carte est posée : libellé (peut être dans l'autre tableau). */
  playedLabel: string | null;
}

const ICONS = { triple: "🥇", double: "🥈", assurance: "🥉", sabotage: "🏮" } as const;

/** Carte du tour : explication, choix du match (et de la cible pour le Sabotage). */
export function CardPanel({
  card,
  canPlay,
  matches,
  targets,
}: {
  card: CardInfo;
  canPlay: boolean;
  matches: Array<{ id: string; label: string; picked: boolean }>;
  targets: Array<{ id: string; pseudo: string }>;
}) {
  const t = useTranslations("Tennis");
  const router = useRouter();
  const [matchId, setMatchId] = useState(card.playedMatchId ?? "");
  const [target, setTarget] = useState(card.targetUserId ?? "");
  const [status, setStatus] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sabotage = card.type === "sabotage";
  const options = sabotage ? matches : matches.filter((m) => m.picked);

  return (
    <div className="rounded-2xl border border-gold/50 bg-card p-4">
      <div className="flex items-center gap-3">
        <span className="text-3xl">{ICONS[card.type]}</span>
        <div className="min-w-0 flex-1">
          <div className="font-bold">{t(`card_${card.type}`)}</div>
          <div className="text-xs text-text-dim">{t(`cardHelp_${card.type}`)}</div>
        </div>
      </div>
      {card.playedLabel && <p className="mt-2 text-sm">{t("cardPlayedOn", { match: card.playedLabel })}</p>}
      {canPlay && (
        <div className="mt-3 flex flex-col gap-2">
          {options.length === 0 ? (
            <p className="text-xs text-text-dim">{t("cardNeedPick")}</p>
          ) : (
            <select value={matchId} onChange={(e) => setMatchId(e.target.value)} className="rounded-lg border border-border bg-bg px-2 py-2 text-sm">
              <option value="">{t("cardChooseMatch")}</option>
              {options.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
          {sabotage && (
            <select value={target} onChange={(e) => setTarget(e.target.value)} className="rounded-lg border border-border bg-bg px-2 py-2 text-sm">
              <option value="">{t("cardChooseTarget")}</option>
              {targets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.pseudo}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={pending || !matchId || (sabotage && !target)}
            onClick={() =>
              start(async () => {
                const r = await playCard(card.id, matchId, sabotage ? target : null);
                setStatus(r.ok ? t("cardSaved") : t(`cardError_${r.error}`));
                if (r.ok) router.refresh();
              })
            }
            className="rounded-xl bg-gold py-2 text-sm font-bold text-on-gold disabled:opacity-50"
          >
            {pending ? t("saving") : card.playedMatchId ? t("cardMove") : t("cardPlay")}
          </button>
          {status && <p className="text-xs text-text-dim">{status}</p>}
        </div>
      )}
    </div>
  );
}
