import { createAdminClient } from "@/velo/lib/supabase/server";
import { getClock } from "@/velo/lib/clock";
import { listAuthUsers } from "@/lib/admin/authUsers";
import { fetchAll } from "@/velo/lib/admin/fetchAll";
import { buildRetention, type RetentionRace } from "@/velo/lib/admin/retention";
import { raceLabel } from "../_components/labels";
import { RaceStats } from "./RaceStats";

export const dynamic = "force-dynamic";

/** Statistiques du vélo : pronostiqueurs par étape fermée (départ passé) de la saison active. */
export default async function VeloAdminStatsPage() {
  const admin = createAdminClient();
  const { now } = await getClock();
  const [authUsers, { data: season }] = await Promise.all([
    listAuthUsers(admin),
    admin.from("seasons").select("id").eq("status", "active").maybeSingle(),
  ]);
  const guestIds = new Set(authUsers.filter((u) => u.is_anonymous).map((u) => u.id));
  const { data: courses } = season
    ? await admin
        .from("stages")
        .select("id, name, location, counts_in_standings, races(id, format, sex, stage_number, locks_at)")
        .eq("season_id", season.id)
    : { data: [] as any[] };
  const closedRaces: RetentionRace[] = (courses ?? []).flatMap((course: any) =>
    (course.races ?? [])
      .filter((race: any) => new Date(race.locks_at) <= now)
      .map((race: any) => ({
        id: race.id,
        label: raceLabel(race),
        stageId: course.id,
        stageLocation: course.name ?? course.location ?? "",
        locksAt: race.locks_at,
        offStandings: course.counts_in_standings === false,
      }))
  );
  const raceIds = closedRaces.map((r) => r.id);
  const predictions = raceIds.length
    ? await fetchAll<{ user_id: string; race_id: string }>((from, to) =>
        admin.from("predictions").select("id, user_id, race_id").in("race_id", raceIds).order("id").range(from, to)
      )
    : [];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-bold">Statistiques</h1>
      <RaceStats retention={buildRetention(closedRaces, predictions, guestIds)} />
    </div>
  );
}
