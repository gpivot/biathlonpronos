"use server";

import { createAdminClient } from "@/velo/lib/supabase/server";
import { requireAdmin } from "@/velo/lib/admin/requireAdmin";
import { scoreSeasonPredictionCategory } from "@/velo/lib/admin/seasonScoring";
import type { SeasonPredictionCategory } from "@/velo/lib/scoring";

export async function saveGlobeRanking(formData: FormData): Promise<{ message: string }> {
  await requireAdmin();
  const admin = createAdminClient();
  const seasonId = String(formData.get("season_id"));
  const category = String(formData.get("category")) as SeasonPredictionCategory;

  const rankedIds = [1, 2, 3, 4, 5]
    .map((rank) => String(formData.get(`rank_${rank}`) ?? "").trim())
    .filter(Boolean);

  const result = await scoreSeasonPredictionCategory(admin, seasonId, category, rankedIds);
  return { message: `${result.scoredPredictions} pronostic(s) noté(s) pour cette catégorie.` };
}
