import Link from "next/link";
import { createAdminClient } from "@/rugby/lib/supabase/server";
import { AdminForm, SubmitButton } from "@/app/(admin-biathlon)/admin/_components/AdminForm";
import { createCompetition } from "./actions";

export const dynamic = "force-dynamic";

const input = "rounded border border-border bg-bg px-2 py-1.5 text-sm";

/** Admin RugbyPronos : compétitions (VI Nations, Coupe du Monde) et création. */
export default async function RugbyAdminHome() {
  const admin = createAdminClient();
  const [{ data: comps }, { count: teamCount }, { data: matches }] = await Promise.all([
    admin.from("competitions").select("id, name, season, is_visible").order("season", { ascending: false }).order("name"),
    admin.from("teams").select("id", { count: "exact", head: true }),
    admin.from("matches").select("competition_id"),
  ]);
  const nb = new Map<string, number>();
  for (const m of matches ?? []) nb.set(m.competition_id, (nb.get(m.competition_id) ?? 0) + 1);

  return (
    <div className="flex flex-col gap-8">
      {!teamCount && (
        <p className="rounded-xl border border-ice/50 bg-card p-4 text-sm">
          Aucune équipe pour l&apos;instant : commence par <Link href="/admin/equipes" className="font-semibold text-ice">Équipes &amp; joueurs</Link> (import CSV possible).
        </p>
      )}
      <section className="flex flex-col gap-3">
        <h1 className="text-xl font-bold">Compétitions</h1>
        {(comps ?? []).map((c) => (
          <Link key={c.id} href={`/admin/competition/${c.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 hover:border-ice">
            <span>
              <span className="block text-sm font-semibold">
                {c.season} · {c.name}
              </span>
              <span className="block text-xs text-text-dim">{nb.get(c.id) ?? 0} matchs</span>
            </span>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${c.is_visible ? "bg-ice/15 text-ice" : "bg-bg text-text-dim"}`}>{c.is_visible ? "visible" : "masquée"}</span>
          </Link>
        ))}
        {(comps ?? []).length === 0 && <p className="text-sm text-text-dim">Aucune compétition pour l&apos;instant.</p>}
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Nouvelle compétition</h2>
        <AdminForm action={createCompetition} successMessage="Compétition créée ✓" className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Nom
            <input name="name" required placeholder="Tournoi des VI Nations 2027" className={`${input} w-72`} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Saison
            <input name="season" type="number" required defaultValue={2027} className={`${input} w-24`} />
          </label>
          <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Créer (masquée aux joueurs)</SubmitButton>
        </AdminForm>
      </section>
    </div>
  );
}
