import Link from "next/link";
import { createAdminClient } from "@/f1/lib/supabase/server";
import { AdminForm, SubmitButton } from "@/app/(admin-biathlon)/admin/_components/AdminForm";
import { toParisWallTime } from "@/lib/displayTimeZone";
import { flagEmoji } from "@/f1/lib/gp";
import { createGrandPrix } from "./actions";
import { GpFields } from "./_components/GpFields";

export const dynamic = "force-dynamic";


/** Admin F1Pronos : Grands Prix de la saison et création. */
export default async function F1AdminHome() {
  const admin = createAdminClient();
  const [{ data: gps }, { count: driverCount }] = await Promise.all([
    admin.from("grands_prix").select("id, season, round, name, country_code, race_at, sprint_at, is_visible").order("season", { ascending: false }).order("round"),
    admin.from("drivers").select("id", { count: "exact", head: true }).eq("active", true),
  ]);
  const nextRound = (gps ?? []).reduce((m, g) => (g.season === (gps ?? [])[0]?.season ? Math.max(m, g.round) : m), 0) + 1;

  return (
    <div className="flex flex-col gap-8">
      {!driverCount && (
        <p className="rounded-xl border border-ice/50 bg-card p-4 text-sm">
          Aucun pilote pour l&apos;instant : commence par <Link href="/admin/pilotes" className="font-semibold text-ice">Pilotes &amp; cotes</Link> (import CSV possible).
        </p>
      )}
      <section className="flex flex-col gap-3">
        <h1 className="text-xl font-bold">Grands Prix</h1>
        {(gps ?? []).map((g) => (
          <Link
            key={g.id}
            href={`/admin/gp/${g.id}`}
            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 hover:border-ice"
          >
            <span>
              <span className="block text-sm font-semibold">
                {g.season} · {g.round}. {flagEmoji(g.country_code)} {g.name} {g.sprint_at ? "· sprint" : ""}
              </span>
              <span className="block text-xs text-text-dim">Départ : {toParisWallTime(new Date(g.race_at)).replace("T", " ")}</span>
            </span>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${g.is_visible ? "bg-ice/15 text-ice" : "bg-bg text-text-dim"}`}>
              {g.is_visible ? "visible" : "masqué"}
            </span>
          </Link>
        ))}
        {(gps ?? []).length === 0 && <p className="text-sm text-text-dim">Aucun Grand Prix pour l&apos;instant.</p>}
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Nouveau Grand Prix</h2>
        <AdminForm action={createGrandPrix} successMessage="Grand Prix créé ✓" className="grid gap-3 sm:grid-cols-2">
          <GpFields defaults={{ season: (gps ?? [])[0]?.season ?? 2027, round: nextRound }} />
          <div className="sm:col-span-2">
            <SubmitButton className="rounded-lg bg-ice px-4 py-2 text-sm font-semibold text-on-ice">Créer (masqué aux joueurs)</SubmitButton>
          </div>
        </AdminForm>
      </section>
    </div>
  );
}
