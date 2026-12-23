import type { ClockRaceOption } from "@/app/(admin-biathlon)/admin/horloge/ClockForm";
import { ClockPage } from "@/app/(admin-biathlon)/admin/horloge/ClockPage";
import { createAdminClient } from "@/f1/lib/supabase/server";
import { GP_COLUMNS, lockTime, type GrandPrix } from "@/f1/lib/gp";

export const dynamic = "force-dynamic";

const SESSIONS = [
  { kind: "pole", label: "Qualifications" },
  { kind: "sprint", label: "Sprint" },
  { kind: "race", label: "Course" },
] as const;

/** Horloge simulée de la F1 : repères sur les qualifications, le sprint et la course de chaque Grand Prix. */
export default async function F1ClockPage() {
  const { data } = await createAdminClient().from("grands_prix").select(GP_COLUMNS).order("race_at");
  const events: ClockRaceOption[] = ((data ?? []) as unknown as GrandPrix[])
    .flatMap((gp) =>
      SESSIONS.flatMap(({ kind, label }) => {
        const at = lockTime(gp, kind);
        return at ? [{ id: `${gp.id}-${kind}`, locksAt: at, label: `${gp.name} — ${label}` }] : [];
      })
    )
    .sort((a, b) => new Date(a.locksAt).getTime() - new Date(b.locksAt).getTime());
  return <ClockPage events={events} eventLabel="du départ d'une séance" />;
}
