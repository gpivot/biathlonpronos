import Link from "next/link";
import { createAdminClient } from "@/tennis/lib/supabase/server";
import { AdminForm, SubmitButton } from "@/app/(admin-biathlon)/admin/_components/AdminForm";
import { createTournament } from "./actions";

export const dynamic = "force-dynamic";

const inputClass = "rounded border border-border bg-bg px-2 py-1.5 text-sm";

/** Admin TennisPronos : liste des tournois et création. */
export default async function TennisAdminHome() {
  const { data: tournaments } = await createAdminClient()
    .from("tournaments")
    .select("id, name, starts_on, ends_on, is_visible")
    .order("starts_on", { ascending: false });

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h1 className="text-xl font-bold">Tournois</h1>
        {(tournaments ?? []).map((t) => (
          <Link
            key={t.id}
            href={`/admin/tournois/${t.id}`}
            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 hover:border-ice"
          >
            <span>
              <span className="block text-sm font-semibold">{t.name}</span>
              <span className="block text-xs text-text-dim">
                {t.starts_on} → {t.ends_on}
              </span>
            </span>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${t.is_visible ? "bg-ice/15 text-ice" : "bg-bg text-text-dim"}`}>
              {t.is_visible ? "visible" : "masqué"}
            </span>
          </Link>
        ))}
        {(tournaments ?? []).length === 0 && <p className="text-sm text-text-dim">Aucun tournoi pour l&apos;instant.</p>}
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Nouveau tournoi</h2>
        <AdminForm action={createTournament} successMessage="Tournoi créé ✓" className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            Nom
            <input name="name" required placeholder="Roland-Garros 2027" className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Début
            <input type="date" name="starts_on" required className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Fin
            <input type="date" name="ends_on" required className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            Fermeture des pronos du tournoi (vainqueur, cotes, Pépite, Géant, nation), heure de Paris
            <input type="datetime-local" name="picks_lock_at" className={inputClass} />
          </label>
          <div className="sm:col-span-2">
            <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Créer (masqué aux joueurs)</SubmitButton>
          </div>
        </AdminForm>
      </section>
    </div>
  );
}
