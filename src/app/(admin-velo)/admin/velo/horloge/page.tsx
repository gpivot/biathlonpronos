import { createAdminClient } from "@/velo/lib/supabase/server";
import { displayedSex } from "@/velo/lib/raceLabel";
import type { ClockRaceOption } from "@/app/(admin-biathlon)/admin/horloge/ClockForm";
import { ClockPage } from "@/app/(admin-biathlon)/admin/horloge/ClockPage";

export const dynamic = "force-dynamic";

const FORMAT_LABELS: Record<string, string> = {
  sprint: "Sprint",
  poursuite: "Poursuite",
  individuel: "Individuel",
  mass_start: "Mass Start",
  relais_h: "Relais Hommes",
  relais_f: "Relais Femmes",
  relais_mixte: "Relais Mixte",
  relais_mixte_simple: "Relais Mixte Simple",
};

export default async function AdminClockPage() {
  const admin = createAdminClient();

  const { data: season } = await admin.from("seasons").select("id").eq("status", "active").maybeSingle();
  const { data: races } = season
    ? await admin
        .from("races")
        .select("id, format, sex, locks_at, stages!inner(location, season_id)")
        .eq("stages.season_id", season.id)
        .order("locks_at", { ascending: true })
    : { data: [] };

  const raceOptions: ClockRaceOption[] = (races ?? []).map((race: any) => ({
    id: race.id,
    locksAt: race.locks_at,
    label: `${race.stages?.location ?? "?"} — ${FORMAT_LABELS[race.format] ?? race.format}${
      displayedSex(race) ? ` ${displayedSex(race) === "F" ? "Femmes" : "Hommes"}` : ""
    }`,
  }));

  return <ClockPage events={raceOptions} eventLabel="du départ d'une étape" />;
}
