import type { ClockRaceOption } from "@/app/(admin-biathlon)/admin/horloge/ClockForm";
import { ClockPage } from "@/app/(admin-biathlon)/admin/horloge/ClockPage";
import { createAdminClient } from "@/tennis/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Horloge simulée du tennis : repères sur la fermeture de chaque tour. */
export default async function TennisClockPage() {
  const { data } = await createAdminClient()
    .from("rounds")
    .select("tournament_id, draw, round, locks_at, tournaments(name)")
    .order("locks_at");
  const events: ClockRaceOption[] = (data ?? []).map((r: any) => ({
    id: `${r.tournament_id}-${r.draw}-${r.round}`,
    locksAt: r.locks_at,
    label: `${r.tournaments?.name ?? "?"} — ${r.draw === "M" ? "Hommes" : "Femmes"}, tour ${r.round}`,
  }));
  return <ClockPage events={events} eventLabel="de la fermeture d'un tour" />;
}
