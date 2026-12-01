import type { ReactNode } from "react";
import { fullAthleteName } from "@/lib/athleteName";
import { nationFlagEmoji } from "@/lib/nationFlags";
import { AdminForm, SubmitButton } from "../_components/AdminForm";
import { updateOddsRow } from "./actions";

const oddsInputClass = "w-14 rounded border border-border bg-card px-1.5 py-1 text-sm";

type OddsMap = Record<string, number>;
type Sex = { value: "F" | "H"; relay: string };

/**
 * Vue « par discipline » : une seule cote par ligne, toutes nations confondues, triée par cote
 * croissante comme dans l'écran de pronostic (les lignes sans cote à la fin, repliées).
 */
export const DISCIPLINES = [
  { value: "sprint", label: "Sprint", kind: "athlete" },
  { value: "poursuite", label: "Poursuite", kind: "athlete" },
  { value: "individuel", label: "Individuel", kind: "athlete" },
  { value: "mass_start", label: "Mass start", kind: "athlete" },
  { value: "gros_globe", label: "Gros globe", kind: "athlete" },
  { value: "meilleur_jeune", label: "Meilleur jeune", kind: "athlete" },
  { value: "relais", label: "Relais", kind: "team" },
  { value: "meilleure_nation", label: "Meilleure nation", kind: "team" },
  { value: "relais_mixte", label: "Relais mixte", kind: "mixed" },
  { value: "relais_mixte_simple", label: "Relais mixte simple", kind: "mixed" },
] as const;

/** Trie par cote croissante puis par nom ; renvoie à part les lignes sans cote (par nom). */
function sortByOdds<T>(rows: T[], oddsOf: (row: T) => number | undefined, nameOf: (row: T) => string): { withOdds: T[]; without: T[] } {
  const byName = (a: T, b: T) => nameOf(a).localeCompare(nameOf(b), "fr");
  const withOdds = rows.filter((r) => oddsOf(r) != null).sort((a, b) => oddsOf(a)! - oddsOf(b)! || byName(a, b));
  const without = rows.filter((r) => oddsOf(r) == null).sort(byName);
  return { withOdds, without };
}

export type DisciplineAthlete = { id: string; first_name: string | null; last_name: string | null; nation_code: string; sex: string };
export type DisciplineNation = { code: string; name: string };

/** Ligne d'un athlète dans la vue par discipline : rang, nom, nation, la seule cote de la discipline. */
function AthleteDisciplineRow({
  rank,
  athlete,
  seasonId,
  format,
  value,
}: {
  rank: number | null;
  athlete: DisciplineAthlete;
  seasonId: string;
  format: string;
  value: number | undefined;
}) {
  const name = fullAthleteName(athlete);
  return (
    <AdminForm
      action={updateOddsRow}
      successMessage={`Cote de ${name} enregistrée ✓`}
      className="flex items-center gap-2 px-2 py-1 text-sm"
    >
      <input type="hidden" name="season_id" value={seasonId} />
      <input type="hidden" name="athlete_id" value={athlete.id} />
      <span className="w-6 shrink-0 text-right text-xs text-text-dim">{rank ?? ""}</span>
      <span className={`min-w-0 flex-1 break-words ${value == null ? "text-text-dim" : ""}`}>
        {nationFlagEmoji(athlete.nation_code)} {name} <span className="text-xs text-text-dim">{athlete.nation_code}</span>
      </span>
      <input name={`odds_${format}`} type="number" min={1} defaultValue={value ?? ""} className={`shrink-0 ${oddsInputClass}`} aria-label={`Cote de ${name}`} />
      <SubmitButton pendingLabel="…" savedLabel="✓" className="shrink-0 rounded border border-border px-2 py-1 text-xs">
        OK
      </SubmitButton>
    </AdminForm>
  );
}

/** Ligne d'une nation (relais, meilleure nation, relais mixtes) dans la vue par discipline. */
function NationDisciplineRow({
  rank,
  nation,
  nationSex,
  seasonId,
  format,
  value,
}: {
  rank: number | null;
  nation: DisciplineNation;
  nationSex: string;
  seasonId: string;
  format: string;
  value: number | undefined;
}) {
  return (
    <AdminForm
      action={updateOddsRow}
      successMessage={`Cote ${nation.name} enregistrée ✓`}
      className="flex items-center gap-2 px-2 py-1 text-sm"
    >
      <input type="hidden" name="season_id" value={seasonId} />
      <input type="hidden" name="nation_code" value={nation.code} />
      <input type="hidden" name="nation_sex" value={nationSex} />
      <span className="w-6 shrink-0 text-right text-xs text-text-dim">{rank ?? ""}</span>
      <span className={`min-w-0 flex-1 break-words ${value == null ? "text-text-dim" : ""}`}>
        {nationFlagEmoji(nation.code)} {nation.name} <span className="text-xs text-text-dim">{nation.code}</span>
      </span>
      <input name={`odds_${format}`} type="number" min={1} defaultValue={value ?? ""} className={`shrink-0 ${oddsInputClass}`} aria-label={`Cote ${nation.name}`} />
      <SubmitButton pendingLabel="…" savedLabel="✓" className="shrink-0 rounded border border-border px-2 py-1 text-xs">
        OK
      </SubmitButton>
    </AdminForm>
  );
}

/** Une liste triée par cote : les lignes avec cote, puis les autres repliées. */
function SortedOddsList<T>({
  title,
  rows,
  rowKey,
  oddsOf,
  nameOf,
  renderRow,
}: {
  title: string;
  rows: T[];
  rowKey: (row: T, value: number | undefined) => string;
  oddsOf: (row: T) => number | undefined;
  nameOf: (row: T) => string;
  renderRow: (row: T, rank: number | null, value: number | undefined) => ReactNode;
}) {
  const { withOdds, without } = sortByOdds(rows, oddsOf, nameOf);
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3">
      <h2 className="text-sm font-semibold">
        {title} <span className="font-normal text-text-dim">· {withOdds.length} avec cote</span>
      </h2>
      {withOdds.length > 0 ? (
        <div className="flex flex-col">
          {withOdds.map((row, i) => (
            <div key={rowKey(row, oddsOf(row))} className="border-t border-border/40 first:border-t-0">{renderRow(row, i + 1, oddsOf(row))}</div>
          ))}
        </div>
      ) : (
        <p className="px-2 text-xs text-text-dim">Aucune cote pour l&apos;instant.</p>
      )}
      {without.length > 0 && (
        <details className="rounded-lg bg-bg/60">
          <summary className="cursor-pointer px-2 py-1.5 text-xs text-text-dim">Sans cote ({without.length}) : ajouter une cote</summary>
          <div className="flex flex-col pb-1">
            {without.map((row) => (
              <div key={rowKey(row, undefined)} className="border-t border-border/40 first:border-t-0">{renderRow(row, null, undefined)}</div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

export function DisciplineView({
  discipline,
  seasonId,
  sexes,
  nations,
  athletes,
  athleteOdds,
  nationOdds,
}: {
  discipline: (typeof DISCIPLINES)[number];
  seasonId: string;
  sexes: ReadonlyArray<Sex>;
  nations: DisciplineNation[];
  athletes: DisciplineAthlete[];
  athleteOdds: Map<string, OddsMap>;
  nationOdds: Map<string, OddsMap>;
}) {
  if (discipline.kind === "mixed") {
    const format = discipline.value;
    const oddsOf = (n: DisciplineNation) => nationOdds.get(`${n.code}|`)?.[format];
    return (
      <SortedOddsList
        title={discipline.label}
        rows={nations}
        rowKey={(n, v) => `${n.code}|${v ?? ""}`}
        oddsOf={oddsOf}
        nameOf={(n) => n.name}
        renderRow={(n, rank, v) => <NationDisciplineRow rank={rank} nation={n} nationSex="" seasonId={seasonId} format={format} value={v} />}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {sexes.map((sex) => {
        const title = `${discipline.label} — ${sex.value === "F" ? "Femmes" : "Hommes"}`;
        if (discipline.kind === "team") {
          const format = discipline.value === "relais" ? sex.relay : discipline.value;
          const oddsOf = (n: DisciplineNation) => nationOdds.get(`${n.code}|${sex.value}`)?.[format];
          return (
            <SortedOddsList
              key={sex.value}
              title={title}
              rows={nations}
              rowKey={(n, v) => `${n.code}|${sex.value}|${v ?? ""}`}
              oddsOf={oddsOf}
              nameOf={(n) => n.name}
              renderRow={(n, rank, v) => (
                <NationDisciplineRow rank={rank} nation={n} nationSex={sex.value} seasonId={seasonId} format={format} value={v} />
              )}
            />
          );
        }
        const format = discipline.value;
        const oddsOf = (a: DisciplineAthlete) => athleteOdds.get(a.id)?.[format];
        return (
          <SortedOddsList
            key={sex.value}
            title={title}
            rows={athletes.filter((a) => a.sex === sex.value)}
            rowKey={(a, v) => `${a.id}|${v ?? ""}`}
            oddsOf={oddsOf}
            nameOf={(a) => `${a.last_name ?? ""} ${a.first_name ?? ""}`}
            renderRow={(a, rank, v) => <AthleteDisciplineRow rank={rank} athlete={a} seasonId={seasonId} format={format} value={v} />}
          />
        );
      })}
    </div>
  );
}
