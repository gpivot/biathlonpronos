"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { loadAiRound, saveResult, type AiRoundState } from "../../actions";
import type { Draw, Round } from "@/tennis/lib/scoring/rules";
import type { MatchOutcome } from "@/tennis/lib/scoring/match";

export interface AdminMatchPlayer {
  name: string;
  seed: number | null;
  nation: string | null;
}

export interface AdminMatch {
  id: string;
  position: number;
  player1: AdminMatchPlayer | null;
  player2: AdminMatchPlayer | null;
  winner: 1 | 2 | null;
  outcome: MatchOutcome | null;
  sets1: number | null;
  sets2: number | null;
  picks: number;
}

interface RowState {
  winner: 1 | 2 | null;
  outcome: MatchOutcome;
  sets1: string;
  sets2: string;
  /** Pré-rempli ou modifié, pas encore enregistré. */
  dirty: boolean;
  fromAi?: string;
  status?: { ok: boolean; message: string };
}

const OUTCOMES: Array<[MatchOutcome, string]> = [
  ["completed", "Terminé"],
  ["retired", "Abandon"],
  ["walkover", "Forfait"],
];

function initialRow(m: AdminMatch): RowState {
  return {
    winner: m.winner,
    outcome: m.outcome ?? "completed",
    sets1: m.sets1?.toString() ?? "",
    sets2: m.sets2?.toString() ?? "",
    dirty: false,
  };
}

/**
 * Résultats d'un tour : saisie match par match (vainqueur, sets, abandon/forfait), pré-remplissage
 * par l'IA, enregistrement d'un match ou de tous les matchs pré-remplis.
 */
export function RoundResults({ tournamentId, draw, round, matches }: { tournamentId: string; draw: Draw; round: Round; matches: AdminMatch[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Record<string, RowState>>(() => Object.fromEntries(matches.map((m) => [m.id, initialRow(m)])));
  const [aiUrl, setAiUrl] = useState("");
  const [ai, setAi] = useState<AiRoundState | null>(null);
  const [aiPending, startAi] = useTransition();
  const [saving, setSaving] = useState<string | null>(null);

  const update = (id: string, patch: Partial<RowState>) =>
    setRows((prev) => ({ ...prev, [id]: { ...prev[id], ...patch, dirty: true, status: undefined } }));

  function runAi() {
    startAi(async () => {
      const outcome = await loadAiRound(tournamentId, draw, round, aiUrl || undefined);
      setAi(outcome);
      if (outcome.rows.length > 0) {
        setRows((prev) => {
          const next = { ...prev };
          for (const r of outcome.rows) {
            if (!next[r.matchId]) continue;
            next[r.matchId] = {
              winner: r.winner,
              outcome: r.outcome ?? "completed",
              sets1: r.sets1?.toString() ?? "",
              sets2: r.sets2?.toString() ?? "",
              dirty: true,
              fromAi: [r.score, r.sources.join(", ")].filter(Boolean).join(" · ") || "IA",
            };
          }
          return next;
        });
      }
    });
  }

  async function save(id: string, clear = false): Promise<boolean> {
    const row = rows[id];
    if (!clear && !row.winner) {
      setRows((prev) => ({ ...prev, [id]: { ...prev[id], status: { ok: false, message: "Choisis le vainqueur." } } }));
      return false;
    }
    setSaving(id);
    const result = await saveResult(
      id,
      clear
        ? null
        : {
            winner: row.winner!,
            outcome: row.outcome,
            sets1: row.sets1 === "" ? null : Number(row.sets1),
            sets2: row.sets2 === "" ? null : Number(row.sets2),
          }
    );
    setSaving(null);
    setRows((prev) => ({
      ...prev,
      [id]: clear && result.ok ? { ...initialRow({ ...matches.find((m) => m.id === id)!, winner: null, outcome: null, sets1: null, sets2: null }), status: result } : { ...prev[id], dirty: !result.ok, status: result },
    }));
    return result.ok;
  }

  async function saveAllDirty() {
    for (const m of matches) {
      if (rows[m.id]?.dirty && rows[m.id].winner) {
        const ok = await save(m.id);
        if (!ok) break;
      }
    }
    router.refresh();
  }

  const dirtyCount = matches.filter((m) => rows[m.id]?.dirty && rows[m.id].winner).length;
  const inputClass = "w-12 rounded border border-border bg-bg px-2 py-1 text-center text-sm";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
        <div className="text-sm font-semibold">Récupérer les résultats avec l&apos;IA</div>
        <p className="text-xs text-text-dim">
          L&apos;IA cherche les matchs du tour pas encore saisis sur le site officiel du tournoi, puis ATP/WTA et L&apos;Équipe, et pré-remplit
          le formulaire. Rien n&apos;est enregistré sans ta validation.
        </p>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-text-dim">Adresse d&apos;une page de résultats (facultatif) : l&apos;IA la lit en premier.</span>
          <input value={aiUrl} onChange={(e) => setAiUrl(e.target.value)} placeholder="https://…" className="rounded border border-border bg-bg px-2 py-1.5 text-sm" />
        </label>
        <div>
          <button type="button" onClick={runAi} disabled={aiPending} className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice disabled:opacity-60">
            {aiPending ? "Recherche en cours (1 à 2 min)…" : "Récupérer avec l'IA"}
          </button>
        </div>
        {ai && (
          <div className={`rounded-lg p-3 text-sm ${ai.ok ? "bg-ice/10" : "bg-red/10 text-red"}`}>
            <p>{ai.message}</p>
            {ai.warnings.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs text-gold">
                {ai.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
            {ai.sources.length > 0 && (
              <p className="mt-1 text-xs text-text-dim">
                Sources :{" "}
                {ai.sources.map((s, i) => (
                  <a key={i} href={s.url} target="_blank" rel="noreferrer" className="mr-2 underline">
                    {s.name}
                  </a>
                ))}
              </p>
            )}
          </div>
        )}
      </div>

      {dirtyCount > 0 && (
        <button type="button" onClick={saveAllDirty} disabled={saving !== null} className="self-start rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-on-gold disabled:opacity-60">
          Enregistrer les {dirtyCount} match(s) pré-rempli(s)
        </button>
      )}

      <ul className="flex flex-col gap-2">
        {matches.map((m) => {
          const row = rows[m.id];
          const ready = !!m.player1 && !!m.player2;
          return (
            <li key={m.id} className={`rounded-xl border bg-card p-3 ${row.dirty ? "border-gold" : "border-border"}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="w-8 text-xs text-text-dim">#{m.position}</span>
                <div className="flex min-w-[220px] flex-1 flex-col gap-1">
                  {[m.player1, m.player2].map((p, i) => {
                    const slot = (i + 1) as 1 | 2;
                    return (
                      <label key={slot} className="flex items-center gap-2 text-sm">
                        <input type="radio" name={`w-${m.id}`} disabled={!ready} checked={row.winner === slot} onChange={() => update(m.id, { winner: slot })} />
                        <span className={`flex-1 ${row.winner === slot ? "font-bold" : ""}`}>
                          {p ? p.name : <span className="text-text-dim">à déterminer</span>}
                          {p?.seed ? <span className="ml-1 text-xs text-text-dim">({p.seed})</span> : null}
                          {p?.nation ? <span className="ml-1 text-xs text-text-dim">{p.nation}</span> : null}
                        </span>
                        <input
                          inputMode="numeric"
                          aria-label="Sets"
                          disabled={!ready || row.outcome === "walkover"}
                          value={slot === 1 ? row.sets1 : row.sets2}
                          onChange={(e) => update(m.id, slot === 1 ? { sets1: e.target.value.replace(/\D/g, "").slice(0, 1) } : { sets2: e.target.value.replace(/\D/g, "").slice(0, 1) })}
                          className={inputClass}
                        />
                      </label>
                    );
                  })}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <select
                    value={row.outcome}
                    disabled={!ready}
                    onChange={(e) => update(m.id, { outcome: e.target.value as MatchOutcome })}
                    className="rounded border border-border bg-bg px-2 py-1 text-sm"
                  >
                    {OUTCOMES.map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    {m.winner && (
                      <button type="button" disabled={saving === m.id} onClick={() => save(m.id, true).then(() => router.refresh())} className="rounded-lg border border-red/40 px-3 py-1 text-xs text-red">
                        Effacer
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!ready || saving === m.id}
                      onClick={() => save(m.id).then((ok) => ok && router.refresh())}
                      className="rounded-lg bg-ice px-3 py-1 text-xs font-semibold text-on-ice disabled:opacity-50"
                    >
                      {saving === m.id ? "…" : "Enregistrer"}
                    </button>
                  </div>
                </div>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-text-dim">
                <span>{m.picks} prono(s)</span>
                {row.fromAi && <span className="text-gold">IA : {row.fromAi}</span>}
                {row.status && <span className={row.status.ok ? "text-ice" : "text-red"}>{row.status.message}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
