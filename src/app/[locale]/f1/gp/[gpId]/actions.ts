"use server";

import { revalidatePath } from "next/cache";
import { getAuthUser } from "@/lib/supabase/server";
import { createClient } from "@/f1/lib/supabase/server";
import { RACE_PICKS, type PickKind } from "@/f1/lib/scoring/rules";

export type SaveF1PicksResult = { ok: true } | { ok: false; error: "auth" | "locked" | "invalid" | "unknown" };

/**
 * Enregistre un prono F1 : 3 pilotes différents pour la course, 1 pour le sprint ou la pole. Les
 * règles d'accès de la base refusent tout prono après la fermeture (qualifications, sprint ou
 * course) ; les pilotes doivent être au départ de ce Grand Prix.
 */
export async function saveF1Picks(gpId: string, kind: PickKind, driverIds: string[]): Promise<SaveF1PicksResult> {
  const {
    data: { user },
  } = await getAuthUser();
  if (!user || user.is_anonymous) return { ok: false, error: "auth" };
  const ids = [...new Set(driverIds)];
  const expected = kind === "race" ? RACE_PICKS : 1;
  if (ids.length !== expected) return { ok: false, error: "invalid" };

  const supabase = createClient();
  const { data: gp } = await supabase.from("grands_prix").select("id, sprint_at").eq("id", gpId).maybeSingle();
  if (!gp || (kind === "sprint" && !gp.sprint_at)) return { ok: false, error: "invalid" };
  const { data: entered } = await supabase.from("gp_drivers").select("driver_id").eq("gp_id", gpId).in("driver_id", ids);
  if ((entered ?? []).length !== ids.length) return { ok: false, error: "invalid" };

  const rows = ids.map((driverId, i) => ({
    user_id: user.id,
    gp_id: gpId,
    kind,
    slot: i + 1,
    driver_id: driverId,
    submitted_at: new Date().toISOString(),
  }));
  // Remplace l'ancien prono (le même pilote peut changer de case : on efface d'abord).
  const { error: deleteError } = await supabase.from("predictions").delete().eq("user_id", user.id).eq("gp_id", gpId).eq("kind", kind);
  if (deleteError) return { ok: false, error: /row-level security/i.test(deleteError.message) ? "locked" : "unknown" };
  const { error } = await supabase.from("predictions").insert(rows);
  if (error) return { ok: false, error: /row-level security/i.test(error.message) ? "locked" : "unknown" };
  revalidatePath(`/[locale]/f1/gp/${gpId}`, "page");
  return { ok: true };
}
