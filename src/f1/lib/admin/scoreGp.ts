import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/admin/fetchAll";
import { buildGpLedger, type GpDriverRow, type PredictionRow } from "../gpLedger";

/**
 * Recalcule tous les points d'un Grand Prix (pole, sprint, course) d'après les résultats saisis :
 * le grand livre du GP est réécrit en entier, ce qui permet de corriger un résultat à tout moment.
 */
export async function scoreGrandPrix(admin: SupabaseClient, gpId: string): Promise<{ rows: number }> {
  const [drivers, predictions] = await Promise.all([
    fetchAll<GpDriverRow>((from, to) =>
      admin
        .from("gp_drivers")
        .select("driver_id, odds, quali_pos, grid_pos, sprint_grid_pos, sprint_pos, race_pos, race_status")
        .eq("gp_id", gpId)
        .order("driver_id")
        .range(from, to)
    ),
    fetchAll<PredictionRow>((from, to) =>
      admin.from("predictions").select("user_id, kind, slot, driver_id").eq("gp_id", gpId).order("user_id").order("kind").order("slot").range(from, to)
    ),
  ]);
  const rows = buildGpLedger(drivers, predictions);
  const { error: deleteError } = await admin.from("score_ledger").delete().eq("gp_id", gpId);
  if (deleteError) throw new Error(deleteError.message);
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin
      .from("score_ledger")
      .insert(rows.slice(i, i + 500).map((r) => ({ ...r, gp_id: gpId, computed_at: new Date().toISOString() })));
    if (error) throw new Error(error.message);
  }
  return { rows: rows.length };
}
