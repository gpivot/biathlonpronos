"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importDrawCsv, loadAiDraw, type DrawImportState } from "../../actions";
import type { Draw } from "@/tennis/lib/scoring/rules";

/** Import du tableau d'un tableau (M ou W) : CSV collé ou chargé, ou trouvé par l'IA, relu puis importé. */
export function DrawImport({ tournamentId, draw, entries, hasResults }: { tournamentId: string; draw: Draw; entries: number; hasResults: boolean }) {
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [url, setUrl] = useState("");
  const [report, setReport] = useState<DrawImportState | null>(null);
  const [aiPending, startAi] = useTransition();
  const [importPending, startImport] = useTransition();

  return (
    <details className="rounded-xl border border-border bg-card p-4" open={entries === 0}>
      <summary className="cursor-pointer text-sm font-semibold">
        Tableau {draw === "M" ? "messieurs" : "dames"} : {entries > 0 ? `${entries} joueurs importés` : "à importer"}
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        {hasResults ? (
          <p className="text-sm text-text-dim">Des résultats sont saisis : le tableau ne peut plus être remplacé.</p>
        ) : (
          <>
            <p className="text-xs text-text-dim">
              Une ligne par joueur, dans l&apos;ordre du tableau de haut en bas (lignes 1 et 2 = match 1). Colonnes : Position ; Prénom ; Nom ;
              Nation ; TS ; Entrée (Q, WC, LL ou vide) ; Cote (vide = grille du règlement). Importer remplace le tableau actuel.
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-1 flex-col gap-1 text-xs">
                <span className="text-text-dim">Page du tableau (facultatif) : l&apos;IA la lit en premier.</span>
                <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className="rounded border border-border bg-bg px-2 py-1.5 text-sm" />
              </label>
              <button
                type="button"
                disabled={aiPending}
                onClick={() =>
                  startAi(async () => {
                    const r = await loadAiDraw(tournamentId, draw, url || undefined);
                    setReport(r);
                    if (r.csv) setCsv(r.csv.replace(/^\uFEFF/, ""));
                  })
                }
                className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice disabled:opacity-60"
              >
                {aiPending ? "Recherche (1 à 3 min)…" : "Récupérer le tableau avec l'IA"}
              </button>
              <label className="cursor-pointer rounded-lg border border-border px-4 py-2 text-sm">
                Charger un CSV
                <input type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => setCsv((await e.target.files?.[0]?.text())?.replace(/^\uFEFF/, "") ?? "")} />
              </label>
            </div>
            <textarea
              value={csv}
              onChange={(e) => setCsv(e.target.value)}
              rows={10}
              placeholder={"Position;Prénom;Nom;Nation;TS;Entrée;Cote\n1;Jannik;Sinner;ITA;1;;"}
              className="rounded border border-border bg-bg px-2 py-1.5 font-mono text-xs"
            />
            <div>
              <button
                type="button"
                disabled={importPending || csv.trim() === ""}
                onClick={() =>
                  startImport(async () => {
                    const r = await importDrawCsv(tournamentId, draw, csv);
                    setReport(r);
                    if (r.ok) router.refresh();
                  })
                }
                className="rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-on-gold disabled:opacity-60"
              >
                {importPending ? "Import…" : "Importer ce tableau"}
              </button>
            </div>
          </>
        )}
        {report && (
          <div className={`rounded-lg p-3 text-sm ${report.ok ? "bg-ice/10" : "bg-red/10 text-red"}`}>
            <p>{report.message}</p>
            {report.errors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs text-gold">
                {report.errors.slice(0, 20).map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            )}
            {report.sources && report.sources.length > 0 && (
              <p className="mt-1 text-xs text-text-dim">
                Sources :{" "}
                {report.sources.map((s, i) => (
                  <a key={i} href={s.url} target="_blank" rel="noreferrer" className="mr-2 underline">
                    {s.name}
                  </a>
                ))}
              </p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
