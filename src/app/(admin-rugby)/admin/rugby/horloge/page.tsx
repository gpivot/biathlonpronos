import type { ClockRaceOption } from "@/app/(admin-biathlon)/admin/horloge/ClockForm";
import { ClockPage } from "@/app/(admin-biathlon)/admin/horloge/ClockPage";
import { createAdminClient } from "@/rugby/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Horloge simulée du rugby : repères sur le coup d'envoi de chaque match. */
export default async function RugbyClockPage() {
  const admin = createAdminClient();
  const [{ data: matches }, { data: teams }] = await Promise.all([
    admin.from("matches").select("id, kickoff_at, home_team_id, away_team_id, competitions(name)").order("kickoff_at"),
    admin.from("teams").select("id, name"),
  ]);
  const names = new Map((teams ?? []).map((t) => [t.id as string, t.name as string]));
  const events: ClockRaceOption[] = (matches ?? []).map((m: any) => ({
    id: m.id,
    locksAt: m.kickoff_at,
    label: `${names.get(m.home_team_id) ?? "?"} – ${names.get(m.away_team_id) ?? "?"} (${m.competitions?.name ?? "?"})`,
  }));
  return <ClockPage events={events} eventLabel="du coup d'envoi d'un match" />;
}
